/**
 * Tenant helpers for schema files and stores: MULTI-TENANT.
 * Tenant-owned tables get a NOT NULL organization_id (FK, cascade), and every
 * query on them is filtered by the scope. A missing scope throws (fail closed):
 * there is no code path that runs an unscoped query.
 * Imported with relative paths from schema files (drizzle-kit ignores tsconfig paths).
 */
import { eq, type SQL } from "drizzle-orm";
import { index, uuid, type AnyPgColumn, type ExtraConfigColumn } from "drizzle-orm/pg-core";
import { assertScope, type TenantScope } from "../../tenancy/scope";
import { organizations } from "./schema/tenancy";

/** Columns to spread into a tenant-owned table. */
export function tenantColumns() {
  return {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
  };
}

/** Extra primary-key columns for a tenant-owned join table. */
export function tenantKey<C>(columns: { organizationId: C }): [C] {
  return [columns.organizationId];
}

/** Extra indexes for a tenant-owned table. */
export function tenantIndexes(name: string, columns: { organizationId: ExtraConfigColumn }) {
  return [index(`${name}_organization_idx`).on(columns.organizationId)];
}

/** WHERE fragment restricting a tenant-owned table to the scope. Fails closed on a missing scope. */
export function tenantWhere(table: { organizationId: AnyPgColumn }, scope: TenantScope): SQL {
  assertScope(scope);
  return eq(table.organizationId, scope.organizationId);
}

/** Values to spread into an INSERT into a tenant-owned table. Fails closed on a missing scope. */
export function tenantValues(scope: TenantScope): { organizationId: string } {
  assertScope(scope);
  return { organizationId: scope.organizationId };
}
