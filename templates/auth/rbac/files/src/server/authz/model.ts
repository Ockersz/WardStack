import { diffChanges } from "@/wardstack/audit";
import type { AuthModel } from "@/wardstack/contracts";
import { assigneeVisibility } from "@/wardstack/visibility";
import { ForbiddenError, ValidationError } from "@/wardstack/errors";
import {
  allPermissionSlugs,
  assertCan,
  defaultRoles,
  isPermissionSlug,
  permissions,
  superRoleNames,
  type Actor,
  type PermissionSlug,
  type RoleDefinition,
} from "@/wardstack/permissions";
import { auditBy, type AuditRecorder } from "@/wardstack/services/audit";
import type { RbacStore } from "./store-contract";

/** Relational RBAC: users -> roles -> resource:action permissions, per scope (organization). */
export function createRbacModel(store: RbacStore): AuthModel {
  const isLocked = (role: string) => superRoleNames.includes(role);
  const roleDefinitions = defaultRoles as Record<string, RoleDefinition>;

  return {
    id: "rbac",
    ...assigneeVisibility,

    async getCapabilities(scope, userId) {
      const roles = await store.getUserRoleNames(scope, userId);
      // Super roles always hold everything, even if a grant row is missing.
      if (roles.some(isLocked)) return [...allPermissionSlugs];
      const slugs = await store.getUserPermissionSlugs(scope, userId);
      return slugs.filter(isPermissionSlug);
    },

    async sync(scopes) {
      await store.upsertPermissions(
        allPermissionSlugs.map((slug) => ({ slug, description: permissions[slug] })),
      );
      const removed = await store.deletePermissionsNotIn(allPermissionSlugs);

      const rolesCreated: string[] = [];
      for (const [name, def] of Object.entries(roleDefinitions)) {
        const created = await store.ensureRole(name, def.description);
        for (const scope of scopes) {
          if (def.permissions === "*") {
            await store.setRoleGrants(scope, name, allPermissionSlugs);
          } else if (created) {
            // Defaults apply only on creation; afterwards the Role Matrix owns the role.
            await store.setRoleGrants(scope, name, [...def.permissions]);
          }
        }
        if (created) rolesCreated.push(name);
      }
      return { permissionsUpserted: allPermissionSlugs.length, permissionsRemoved: removed, rolesCreated };
    },

    async initializeScope(scope) {
      for (const [name, def] of Object.entries(roleDefinitions)) {
        await store.ensureRole(name, def.description);
        await store.setRoleGrants(scope, name, def.permissions === "*" ? allPermissionSlugs : [...def.permissions]);
      }
    },

    async listRoles() {
      const roles = await store.listRoles();
      return roles.map((r) => ({ ...r, locked: isLocked(r.name) }));
    },

    getUserRoles: (scope, userId) => store.getUserRoleNames(scope, userId),
    setUserRoles: (scope, userId, roleNames) => store.setUserRoleNames(scope, userId, [...new Set(roleNames)]),
  };
}

/**
 * Role Matrix service (RBAC only). Needs roles:manage. Locked roles cannot be edited.
 * Reads and writes only the actor's current scope (organization).
 */
export function createRoleMatrixService(store: RbacStore, model: AuthModel, audit: AuditRecorder) {
  return {
    async get(actor: Actor) {
      assertCan(actor, "roles:manage");
      const [roles, grants] = await Promise.all([model.listRoles(), store.getRoleGrants(actor.scope)]);
      return {
        roles,
        permissions: allPermissionSlugs.map((slug) => ({ slug, description: permissions[slug] })),
        grants: Object.fromEntries(
          roles.map((r) => [r.name, r.locked ? [...allPermissionSlugs] : (grants[r.name] ?? []).filter(isPermissionSlug)]),
        ) as Record<string, PermissionSlug[]>,
      };
    },

    /** Replaces grants, in the actor's scope, for every editable role listed in `grants`. */
    async save(actor: Actor, grants: Record<string, string[]>) {
      assertCan(actor, "roles:manage");
      const roles = await model.listRoles();
      const known = new Map(roles.map((r) => [r.name, r]));
      for (const [roleName, slugs] of Object.entries(grants)) {
        const role = known.get(roleName);
        if (!role) throw new ValidationError({ _form: `Unknown role: ${roleName}` });
        if (role.locked) throw new ForbiddenError(undefined, `${roleName} always has every permission and cannot be edited.`);
        const bad = slugs.filter((s) => !isPermissionSlug(s));
        if (bad.length) throw new ValidationError({ _form: `Unknown permission: ${bad.join(", ")}` });
      }
      const current = await store.getRoleGrants(actor.scope);
      for (const [roleName, slugs] of Object.entries(grants)) {
        const next = [...new Set(slugs)];
        await store.setRoleGrants(actor.scope, roleName, next);
        // One audit entry per role whose grants actually changed (slugs only: allow-listed).
        const changes = diffChanges(
          { permissions: [...(current[roleName] ?? [])].sort() },
          { permissions: [...next].sort() },
          ["permissions"],
        );
        if (changes) {
          await audit.record(actor.scope, auditBy(actor, { action: "roles:update", resourceType: "role", resourceId: roleName, changes }));
        }
      }
    },
  };
}
