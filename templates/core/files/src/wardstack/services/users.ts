import { z } from "zod";
import type { AuthModel, DataStore, TenancyRuntime, UserRecord } from "../contracts";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { diffChanges } from "../audit";
import { hashPassword } from "../password";
import { assertCan, type Actor } from "../permissions";
import { auditBy } from "./audit";

/** The only user fields the audit log may contain. Never the password or its hash. */
const USER_CREATE_AUDIT_FIELDS = ["email", "name", "roles"] as const;
const USER_UPDATE_AUDIT_FIELDS = ["name", "isActive", "roles"] as const;
const auditView = (u: { email: string; name: string; isActive: boolean; roles: string[] }) => ({
  email: u.email,
  name: u.name,
  isActive: u.isActive,
  roles: [...u.roles].sort(),
});

const createUserSchema = z.strictObject({
  email: z.email("Enter a valid email").transform((v) => v.trim().toLowerCase()),
  name: z.string().trim().min(1, "Required").max(200),
  password: z.string().min(8, "At least 8 characters").max(200),
  roles: z.array(z.string()).default([]),
});

const updateUserSchema = z.strictObject({
  name: z.string().trim().min(1, "Required").max(200).optional(),
  isActive: z.boolean().optional(),
  roles: z.array(z.string()).optional(),
  password: z.string().min(8, "At least 8 characters").max(200).optional(),
});

function fieldErrors(error: z.ZodError): ValidationError {
  const out: Record<string, string> = {};
  for (const i of error.issues) out[i.path.length ? String(i.path[0]) : "_form"] ??= i.message;
  return new ValidationError(out);
}

export interface UserWithRoles extends UserRecord {
  /** Roles in the actor's active scope. */
  roles: string[];
}

export interface UserDetail extends UserWithRoles {
  /**
   * May this actor change the person's name or password? Only for yourself, or
   * for people who belong to no other organization: an admin of one branch must
   * never be able to take over an account that has access to another.
   */
  identityEditable: boolean;
}

/**
 * Users are global identities; membership, status and roles are per scope.
 * Users outside the actor's scope are invisible (404).
 */
export function createUsersService(store: DataStore, authz: AuthModel, tenancy: TenancyRuntime) {
  async function assertRolesExist(roles: string[]) {
    const known = new Set((await authz.listRoles()).map((r) => r.name));
    const unknown = roles.filter((r) => !known.has(r));
    if (unknown.length) throw new ValidationError({ roles: `Unknown role: ${unknown.join(", ")}` });
  }

  async function member(actor: Actor, id: string): Promise<UserRecord> {
    const user = await store.members.get(actor.scope, id);
    if (!user) throw new NotFoundError("User not found.");
    return user;
  }

  const service = {
    async list(actor: Actor): Promise<UserWithRoles[]> {
      assertCan(actor, "users:view");
      const users = await store.members.list(actor.scope);
      return Promise.all(users.map(async (u) => ({ ...u, roles: await authz.getUserRoles(actor.scope, u.id) })));
    },

    async get(actor: Actor, id: string): Promise<UserDetail> {
      assertCan(actor, "users:view");
      const user = await member(actor, id);
      return {
        ...user,
        roles: await authz.getUserRoles(actor.scope, id),
        identityEditable: id === actor.userId || (await tenancy.isExclusiveMember(actor.scope, id)),
      };
    },

    /**
     * Creates the person and adds them to the actor's scope. If the email already
     * exists elsewhere (multi-tenant), the existing person is added instead; their
     * name and password are left untouched.
     */
    async create(actor: Actor, raw: unknown): Promise<UserWithRoles> {
      assertCan(actor, "users:manage");
      const parsed = createUserSchema.safeParse(raw);
      if (!parsed.success) throw fieldErrors(parsed.error);
      const input = parsed.data;
      await assertRolesExist(input.roles);

      const existing = await store.users.findByEmail(input.email);
      if (existing && (await store.members.get(actor.scope, existing.id))) {
        throw new ConflictError("A user with that email already exists.");
      }
      const user =
        existing ??
        (await store.users.create({
          email: input.email,
          name: input.name,
          passwordHash: await hashPassword(input.password),
          isActive: true,
        }));
      await store.members.add(actor.scope, user.id);
      await authz.setUserRoles(actor.scope, user.id, input.roles);
      const added = { ...(await member(actor, user.id)), roles: input.roles };
      await store.audit.record(
        actor.scope,
        auditBy(actor, {
          action: "user:create",
          resourceType: "user",
          resourceId: user.id,
          changes: diffChanges(null, auditView(added), USER_CREATE_AUDIT_FIELDS),
        }),
      );
      return added;
    },

    /**
     * Roles and active status apply to the actor's scope only. You cannot change
     * your own roles or deactivate yourself (lock-out protection).
     */
    async update(actor: Actor, id: string, raw: unknown): Promise<UserDetail> {
      assertCan(actor, "users:manage");
      const parsed = updateUserSchema.safeParse(raw);
      if (!parsed.success) throw fieldErrors(parsed.error);
      const input = parsed.data;
      await member(actor, id);
      const before = await service.get(actor, id);
      if (id === actor.userId && (input.isActive === false || input.roles !== undefined)) {
        throw new ForbiddenError(undefined, "You cannot change your own roles or deactivate yourself.");
      }
      const identityChange = input.name !== undefined || input.password !== undefined;
      if (identityChange && id !== actor.userId && !(await tenancy.isExclusiveMember(actor.scope, id))) {
        throw new ForbiddenError(undefined, "This person also belongs to another organization. Only they can change their name or password.");
      }
      if (input.roles) {
        await assertRolesExist(input.roles);
        await authz.setUserRoles(actor.scope, id, input.roles);
      }
      if (input.isActive !== undefined) await store.members.setActive(actor.scope, id, input.isActive);
      if (identityChange) {
        await store.users.update(id, {
          name: input.name,
          passwordHash: input.password ? await hashPassword(input.password) : undefined,
        });
        // A new password revokes every existing session of that user (also a stolen one).
        // When you change your own password, the caller re-issues your cookie.
        if (input.password) await store.users.bumpTokenVersion(id);
      }
      const after = await service.get(actor, id);
      // Redaction: only allow-listed fields, plus a flag. Never the password or its hash.
      const diff = diffChanges(auditView(before), auditView(after), USER_UPDATE_AUDIT_FIELDS);
      const changes = input.password ? { ...diff, passwordChanged: true } : diff;
      if (changes) {
        await store.audit.record(actor.scope, auditBy(actor, { action: "user:update", resourceType: "user", resourceId: id, changes }));
      }
      return after;
    },
  };

  return service;
}

export type UsersService = ReturnType<typeof createUsersService>;
