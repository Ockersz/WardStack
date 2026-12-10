/**
 * The storage contract of a resource added with `npx create-wardstack add resource`.
 * Pure TypeScript. Each database adapter's generated store implements it
 * (src/server/db/resources/<name>.ts); src/wardstack/testing/memory-resource-store.ts
 * is the reference implementation for unit tests.
 */
import type { TenantScope, VisibilityFilter } from "./contracts";

/** Columns every resource has. */
export interface ResourceRecordBase {
  id: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ResourceStore<R extends ResourceRecordBase, New, Patch> {
  /**
   * Newest first. Only the records `visibility` allows: `{ all: true }`, or the
   * records matching ANY given criterion (an assignee or an id). A filter with
   * no criteria returns nothing (fail closed). Malformed ids are ignored.
   */
  list(scope: TenantScope, visibility: VisibilityFilter): Promise<R[]>;
  /** null when missing OR owned by another tenant. */
  findById(scope: TenantScope, id: string): Promise<R | null>;
  create(scope: TenantScope, input: New): Promise<R>;
  update(scope: TenantScope, id: string, patch: Patch): Promise<R | null>;
  /** false when missing OR owned by another tenant. */
  delete(scope: TenantScope, id: string): Promise<boolean>;
}
