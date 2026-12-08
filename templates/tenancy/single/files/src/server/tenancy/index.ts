/**
 * Tenancy runtime: SINGLE organization. Every user belongs to the one implicit
 * scope; there is nothing to switch to.
 */
import { scopeFor } from "@/tenancy/scope";
import type { TenancyRuntime } from "@/wardstack/contracts";

const scope = scopeFor("");

export const tenancy: TenancyRuntime = {
  mode: "single",
  async membershipScope() {
    return null;
  },
  async defaultScope() {
    return scope;
  },
  async listOrganizations() {
    return [];
  },
  async getOrganization() {
    return null;
  },
  async isExclusiveMember() {
    return true;
  },
  async allScopes() {
    return [scope];
  },
  async ensureOrganization() {
    return { scope, created: false };
  },
};
