/**
 * Tenant helpers for schema files and stores: SINGLE organization.
 * No organization_id columns exist, so every helper is a no-op. The same calls
 * add and filter organization_id in multi-tenant projects.
 * Imported with relative paths from schema files (drizzle-kit ignores tsconfig paths).
 */
import type { SQL } from "drizzle-orm";
import { assertScope, type TenantScope } from "../../tenancy/scope";

/** Columns to spread into a tenant-owned table. */
export function tenantColumns() {
  return {};
}

/** Extra primary-key columns for a tenant-owned join table. */
export function tenantKey(_columns: object): never[] {
  return [];
}

/** Extra indexes for a tenant-owned table. */
export function tenantIndexes(_name: string, _columns: object): never[] {
  return [];
}

/** WHERE fragment restricting a tenant-owned table to the scope. Fails closed on a missing scope. */
export function tenantWhere(_table: object, scope: TenantScope): SQL | undefined {
  assertScope(scope);
  return undefined;
}

/** Values to spread into an INSERT into a tenant-owned table. Fails closed on a missing scope. */
export function tenantValues(scope: TenantScope): Record<string, never> {
  assertScope(scope);
  return {};
}
