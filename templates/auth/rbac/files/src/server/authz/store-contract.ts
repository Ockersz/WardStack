import type { TenantScope } from "@/tenancy/scope";

/**
 * Storage the RBAC model needs. Each DB adapter that supports RBAC implements
 * this in templates/auth/rbac/with/db-<id>/ (generated to src/server/authz/store.ts).
 *
 * Permissions and role names are global. Role grants and user-role assignments
 * belong to a scope (an organization in multi-tenant projects), so one
 * organization's Role Matrix never changes another's. Scoped methods must fail
 * closed on a missing scope.
 */
export interface RbacStore {
  /** Insert or update descriptions. */
  upsertPermissions(perms: { slug: string; description: string }[]): Promise<void>;
  /** Delete permissions (and their grants in every scope) whose slug is not listed. Returns deleted slugs. */
  deletePermissionsNotIn(slugs: string[]): Promise<string[]>;
  /** Creates the role if missing. Returns true if it was created. */
  ensureRole(name: string, description: string): Promise<boolean>;
  listRoles(): Promise<{ name: string; description: string | null }[]>;
  /** roleName -> granted slugs, in this scope. */
  getRoleGrants(scope: TenantScope): Promise<Record<string, string[]>>;
  /** Replace a role's grants in this scope with exactly these slugs. */
  setRoleGrants(scope: TenantScope, roleName: string, slugs: string[]): Promise<void>;
  getUserRoleNames(scope: TenantScope, userId: string): Promise<string[]>;
  /** Replace a user's roles in this scope with exactly these names. */
  setUserRoleNames(scope: TenantScope, userId: string, roleNames: string[]): Promise<void>;
  /** Distinct slugs granted through all of the user's roles in this scope. */
  getUserPermissionSlugs(scope: TenantScope, userId: string): Promise<string[]>;
}
