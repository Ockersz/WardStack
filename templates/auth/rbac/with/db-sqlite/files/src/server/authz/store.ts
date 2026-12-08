import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { isUuid } from "@/server/db/ids";
import { permissions, rolePermissions, roles, userRoles } from "@/server/db/schema/rbac";
import { tenantValues, tenantWhere } from "@/server/db/tenant";
import type { RbacStore } from "./store-contract";

/**
 * SQLite (libSQL) implementation of RbacStore, with the same semantics as the
 * Postgres one. Grants and user roles are filtered by tenantWhere/tenantValues,
 * which fail closed on a missing scope. Transactions are libSQL write
 * transactions (BEGIN IMMEDIATE), so concurrent saves wait instead of failing.
 */
export const rbacStore: RbacStore = {
  async upsertPermissions(perms) {
    for (const p of perms) {
      await getDb()
        .insert(permissions)
        .values(p)
        .onConflictDoUpdate({ target: permissions.slug, set: { description: p.description } });
    }
  },

  async deletePermissionsNotIn(slugs) {
    const deleted = await getDb()
      .delete(permissions)
      .where(slugs.length ? notInArray(permissions.slug, slugs) : undefined)
      .returning({ slug: permissions.slug });
    return deleted.map((d) => d.slug);
  },

  async ensureRole(name, description) {
    const inserted = await getDb()
      .insert(roles)
      .values({ name, description })
      .onConflictDoNothing({ target: roles.name })
      .returning({ id: roles.id });
    return inserted.length > 0;
  },

  async listRoles() {
    return getDb().select({ name: roles.name, description: roles.description }).from(roles).orderBy(asc(roles.name));
  },

  async getRoleGrants(scope) {
    const rows = await getDb()
      .select({ role: roles.name, slug: permissions.slug })
      .from(rolePermissions)
      .innerJoin(roles, eq(roles.id, rolePermissions.roleId))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(tenantWhere(rolePermissions, scope));
    const out: Record<string, string[]> = {};
    for (const r of rows) (out[r.role] ??= []).push(r.slug);
    return out;
  },

  async setRoleGrants(scope, roleName, slugs) {
    const scoped = tenantWhere(rolePermissions, scope);
    const values = tenantValues(scope);
    await getDb().transaction(async (tx) => {
      const [role] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.name, roleName)).limit(1);
      if (!role) throw new Error(`Unknown role: ${roleName}`);
      await tx.delete(rolePermissions).where(and(scoped, eq(rolePermissions.roleId, role.id)));
      if (!slugs.length) return;
      const perms = await tx.select({ id: permissions.id }).from(permissions).where(inArray(permissions.slug, slugs));
      if (perms.length) {
        await tx.insert(rolePermissions).values(perms.map((p) => ({ roleId: role.id, permissionId: p.id, ...values })));
      }
    });
  },

  async getUserRoleNames(scope, userId) {
    const scoped = tenantWhere(userRoles, scope);
    if (!isUuid(userId)) return [];
    const rows = await getDb()
      .select({ name: roles.name })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(and(scoped, eq(userRoles.userId, userId)))
      .orderBy(asc(roles.name));
    return rows.map((r) => r.name);
  },

  async setUserRoleNames(scope, userId, roleNames) {
    const scoped = tenantWhere(userRoles, scope);
    const values = tenantValues(scope);
    if (!isUuid(userId)) throw new Error("Invalid user id");
    await getDb().transaction(async (tx) => {
      await tx.delete(userRoles).where(and(scoped, eq(userRoles.userId, userId)));
      if (!roleNames.length) return;
      const found = await tx.select({ id: roles.id }).from(roles).where(inArray(roles.name, roleNames));
      if (found.length !== roleNames.length) throw new Error(`Unknown role in: ${roleNames.join(", ")}`);
      await tx.insert(userRoles).values(found.map((r) => ({ userId, roleId: r.id, ...values })));
    });
  },

  async getUserPermissionSlugs(scope, userId) {
    // Both tables are restricted to the same scope, so grants never leak across organizations.
    const where = and(tenantWhere(userRoles, scope), tenantWhere(rolePermissions, scope));
    if (!isUuid(userId)) return [];
    const rows = await getDb()
      .selectDistinct({ slug: permissions.slug })
      .from(userRoles)
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
      .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
      .where(and(where, eq(userRoles.userId, userId)));
    return rows.map((r) => r.slug);
  },
};
