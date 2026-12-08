/**
 * Tenancy contract: MULTI-TENANT organizations.
 *
 * Every tenant-owned read and write carries `{ organizationId }`. The type makes
 * it impossible to call a store without a scope, and `assertScope` fails closed
 * at runtime if one is missing or empty (e.g. after an unsafe cast).
 * Pure TypeScript: no framework, UI or database imports.
 */
import { TenantScopeError } from "../wardstack/errors";

export type TenancyMode = "single" | "multi";
export const TENANCY: TenancyMode = "multi";

export interface TenantScope {
  readonly organizationId: string;
}

export function scopeFor(organizationId: string): TenantScope {
  if (typeof organizationId !== "string" || organizationId === "") throw new TenantScopeError();
  return Object.freeze({ organizationId });
}

export function organizationIdOf(scope: TenantScope): string | null {
  assertScope(scope);
  return scope.organizationId;
}

/** Fails closed: never fall back to an unscoped query. */
export function assertScope(scope: TenantScope | null | undefined): asserts scope is TenantScope {
  if (!scope || typeof scope.organizationId !== "string" || scope.organizationId === "") {
    throw new TenantScopeError();
  }
}

/** Stable key for maps (tests, caches). */
export function scopeKey(scope: TenantScope): string {
  assertScope(scope);
  return scope.organizationId;
}
