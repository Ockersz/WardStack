/**
 * Tenancy contract: SINGLE organization.
 *
 * The whole deployment is one tenant, so the scope is empty and every helper
 * is a no-op. Core code passes scopes around exactly as in multi-tenant
 * projects, so services are shared between both modes.
 * Pure TypeScript: no framework, UI or database imports.
 */
import { TenantScopeError } from "../wardstack/errors";

export type TenancyMode = "single" | "multi";
export const TENANCY: TenancyMode = "single";

export type TenantScope = Readonly<Record<string, never>>;

const SCOPE: TenantScope = Object.freeze({});

export function scopeFor(_organizationId: string): TenantScope {
  return SCOPE;
}

export function organizationIdOf(_scope: TenantScope): string | null {
  return null;
}

/** Fails closed on a missing scope. */
export function assertScope(scope: TenantScope | null | undefined): asserts scope is TenantScope {
  if (!scope || typeof scope !== "object") throw new TenantScopeError();
}

/** Stable key for maps (tests, caches). */
export function scopeKey(scope: TenantScope): string {
  assertScope(scope);
  return "";
}
