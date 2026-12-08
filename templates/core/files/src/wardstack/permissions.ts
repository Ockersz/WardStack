import { defaultRoles, newUserDefaultRoles, permissions, type PermissionSlug, type RoleDefinition } from "../../permissions.config";
import type { TenantScope } from "../tenancy/scope";
import { ForbiddenError } from "./errors";

export { permissions, defaultRoles, newUserDefaultRoles };
export type { PermissionSlug, RoleDefinition };

export const allPermissionSlugs = Object.keys(permissions) as PermissionSlug[];

export function isPermissionSlug(value: string): value is PermissionSlug {
  return Object.prototype.hasOwnProperty.call(permissions, value);
}

/** Names of roles that always hold every permission (`permissions: "*"`). */
export const superRoleNames: string[] = Object.entries(defaultRoles as Record<string, RoleDefinition>)
  .filter(([, def]) => def.permissions === "*")
  .map(([name]) => name);

/** The logged-in user in their active scope, with capabilities resolved by the auth model. */
export interface Actor {
  userId: string;
  email: string;
  name: string;
  /** Every tenant-owned read/write uses this scope. */
  scope: TenantScope;
  /** Active organization (multi-tenant), or null (single-tenant). */
  organizationId: string | null;
  /** Roles in the active scope. */
  roles: string[];
  capabilities: ReadonlySet<PermissionSlug>;
  /** The user's current session version. Signed into the session token; bumping it revokes every older token. */
  tokenVersion: number;
}

export function can(actor: Pick<Actor, "capabilities"> | null | undefined, slug: PermissionSlug): boolean {
  return !!actor && actor.capabilities.has(slug);
}

/** Throws ForbiddenError unless the actor holds `slug`. Call this before any data access. */
export function assertCan(actor: Pick<Actor, "capabilities">, slug: PermissionSlug): void {
  if (!can(actor, slug)) throw new ForbiddenError(slug);
}

/**
 * Field-level protection. For every field present in `input`, the actor needs the
 * field's own permission (from `fieldPermissions`) or else `defaultPermission`.
 * Present-but-unauthorized fields are rejected, not silently dropped: a disabled
 * input is never submitted by a browser, so its presence means a tampered request.
 */
export function assertFieldPermissions<T extends Record<string, unknown>>(
  actor: Pick<Actor, "capabilities">,
  input: T,
  fieldPermissions: Partial<Record<keyof T, PermissionSlug>>,
  defaultPermission: PermissionSlug,
): void {
  for (const key of Object.keys(input) as (keyof T)[]) {
    if (input[key] === undefined) continue;
    const required = fieldPermissions[key] ?? defaultPermission;
    if (!can(actor, required)) {
      throw new ForbiddenError(required, `You cannot change "${String(key)}" (needs ${required}).`);
    }
  }
}
