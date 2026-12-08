import { beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, ValidationError } from "@/wardstack/errors";
import { allPermissionSlugs, defaultRoles, superRoleNames, type Actor, type PermissionSlug } from "@/wardstack/permissions";
import { createRbacModel, createRoleMatrixService } from "./model";
import type { RbacStore } from "./store-contract";
import { createMemoryStore } from "@/wardstack/testing/memory-store";
import { organizationIdOf, scopeFor, scopeKey, TENANCY, type TenantScope } from "@/tenancy/scope";

/** In-memory RbacStore with the same semantics as the SQL implementations (scoped, fail closed). */
function createMemoryRbacStore() {
  const permissions = new Map<string, string>();
  const roles = new Map<string, string | null>();
  /** scopeKey|role -> slugs */
  const grants = new Map<string, Set<string>>();
  /** scopeKey|user -> roles */
  const userRoles = new Map<string, Set<string>>();
  const k = (scope: TenantScope, id: string) => `${scopeKey(scope)}|${id}`;

  const store: RbacStore = {
    async upsertPermissions(perms) {
      for (const p of perms) permissions.set(p.slug, p.description);
    },
    async deletePermissionsNotIn(slugs) {
      const removed = [...permissions.keys()].filter((s) => !slugs.includes(s));
      for (const s of removed) {
        permissions.delete(s);
        for (const g of grants.values()) g.delete(s);
      }
      return removed;
    },
    async ensureRole(name, description) {
      if (roles.has(name)) return false;
      roles.set(name, description);
      return true;
    },
    async listRoles() {
      return [...roles].map(([name, description]) => ({ name, description })).sort((a, b) => a.name.localeCompare(b.name));
    },
    async getRoleGrants(scope) {
      const prefix = k(scope, "");
      return Object.fromEntries(
        [...grants].filter(([key]) => key.startsWith(prefix)).map(([key, s]) => [key.slice(prefix.length), [...s]]),
      );
    },
    async setRoleGrants(scope, roleName, slugs) {
      if (!roles.has(roleName)) throw new Error(`Unknown role: ${roleName}`);
      grants.set(k(scope, roleName), new Set(slugs.filter((s) => permissions.has(s))));
    },
    async getUserRoleNames(scope, userId) {
      return [...(userRoles.get(k(scope, userId)) ?? [])].sort();
    },
    async setUserRoleNames(scope, userId, names) {
      for (const n of names) if (!roles.has(n)) throw new Error(`Unknown role: ${n}`);
      userRoles.set(k(scope, userId), new Set(names));
    },
    async getUserPermissionSlugs(scope, userId) {
      const out = new Set<string>();
      for (const r of userRoles.get(k(scope, userId)) ?? []) for (const s of grants.get(k(scope, r)) ?? []) out.add(s);
      return [...out];
    },
  };
  const grantsOf = (role: string, scope: TenantScope = A) => grants.get(k(scope, role));
  return { store, permissions, grantsOf };
}

/** Two scopes. In single-tenant projects both map to the one implicit scope. */
const A = scopeFor("org-a");
const B = scopeFor("org-b");

const actorWith = (...caps: PermissionSlug[]): Actor => ({
  userId: "u",
  email: "u@t.dev",
  name: "U",
  scope: A,
  organizationId: organizationIdOf(A),
  roles: [],
  capabilities: new Set(caps),
  tokenVersion: 0,
});

const sorted = (xs: Iterable<string>) => [...xs].sort();
const lockedRole = superRoleNames[0]!;
const editableRoles = Object.entries(defaultRoles)
  .filter(([, d]) => d.permissions !== "*")
  .map(([name, d]) => ({ name, defaults: d.permissions as readonly string[] }));
const editable = editableRoles[0]!;

describe("RBAC model: sync()", () => {
  let mem: ReturnType<typeof createMemoryRbacStore>;
  let model: ReturnType<typeof createRbacModel>;
  beforeEach(() => {
    mem = createMemoryRbacStore();
    model = createRbacModel(mem.store);
  });

  it("creates every permission and default role on first run", async () => {
    const report = await model.sync([A]);
    expect(report.permissionsUpserted).toBe(allPermissionSlugs.length);
    expect(sorted(report.rolesCreated)).toEqual(sorted(Object.keys(defaultRoles)));
    expect(sorted(mem.permissions.keys())).toEqual(sorted(allPermissionSlugs));
    for (const r of editableRoles) expect(sorted(mem.grantsOf(r.name)!)).toEqual(sorted(r.defaults));
  });

  it("is idempotent", async () => {
    await model.sync([A]);
    const before = await mem.store.getRoleGrants(A);
    const second = await model.sync([A]);
    expect(second.rolesCreated).toEqual([]);
    expect(second.permissionsRemoved).toEqual([]);
    expect(await mem.store.getRoleGrants(A)).toEqual(before);
  });

  it("removes stale slugs and their grants", async () => {
    await model.sync([A]);
    await mem.store.upsertPermissions([{ slug: "legacy:thing", description: "old" }]);
    await mem.store.setRoleGrants(A, editable.name, [...editable.defaults, "legacy:thing"]);
    const report = await model.sync([A]);
    expect(report.permissionsRemoved).toEqual(["legacy:thing"]);
    expect(mem.permissions.has("legacy:thing")).toBe(false);
    expect(mem.grantsOf(editable.name)!.has("legacy:thing")).toBe(false);
  });

  it("preserves custom edits on non-locked roles", async () => {
    await model.sync([A]);
    await mem.store.setRoleGrants(A, editable.name, ["jobs:view"]);
    await model.sync([A]);
    expect(sorted(mem.grantsOf(editable.name)!)).toEqual(["jobs:view"]);
  });

  it("always re-grants every slug to '*' roles", async () => {
    await model.sync([A]);
    await mem.store.setRoleGrants(A, lockedRole, []);
    await model.sync([A]);
    expect(sorted(mem.grantsOf(lockedRole)!)).toEqual(sorted(allPermissionSlugs));
  });

  it("resolves capabilities from roles; '*' roles get everything", async () => {
    await model.sync([A]);
    await model.setUserRoles(A, "admin", [lockedRole]);
    await model.setUserRoles(A, "e", [editable.name]);
    await mem.store.setRoleGrants(A, lockedRole, []); // even with a missing grant row
    expect(sorted(await model.getCapabilities(A, "admin"))).toEqual(sorted(allPermissionSlugs));
    expect(sorted(await model.getCapabilities(A, "e"))).toEqual(sorted(editable.defaults));
    expect(await model.getCapabilities(A, "nobody")).toEqual([]);
  });

  it("marks '*' roles as locked", async () => {
    await model.sync([A]);
    const roles = await model.listRoles();
    expect(roles.find((r) => r.name === lockedRole)?.locked).toBe(true);
    expect(roles.find((r) => r.name === editable.name)?.locked).toBe(false);
  });

  it("initializeScope gives a new scope the default grants", async () => {
    await model.sync([A]);
    await mem.store.setRoleGrants(A, editable.name, ["jobs:view"]);
    await model.initializeScope(B);
    expect(sorted(mem.grantsOf(editable.name, B)!)).toEqual(sorted(editable.defaults));
    expect(sorted(mem.grantsOf(lockedRole, B)!)).toEqual(sorted(allPermissionSlugs));
  });

  it("fails closed without a scope", async () => {
    const missing = (TENANCY === "multi" ? {} : undefined) as unknown as TenantScope;
    await expect(model.getCapabilities(missing, "u")).rejects.toThrow();
    await expect(model.setUserRoles(missing, "u", [lockedRole])).rejects.toThrow();
  });
});

describe.runIf(TENANCY === "multi")("RBAC across organizations", () => {
  it("roles and grants in one organization do not apply in another", async () => {
    const mem = createMemoryRbacStore();
    const model = createRbacModel(mem.store);
    await model.sync([]);
    await model.initializeScope(A);
    await model.initializeScope(B);
    await model.setUserRoles(A, "u", [lockedRole]);
    await model.setUserRoles(B, "u", [editable.name]);
    expect(sorted(await model.getCapabilities(A, "u"))).toEqual(sorted(allPermissionSlugs));
    expect(sorted(await model.getCapabilities(B, "u"))).toEqual(sorted(editable.defaults));

    const matrix = createRoleMatrixService(mem.store, model, createMemoryStore().audit);
    await matrix.save(actorWith("roles:manage"), { [editable.name]: [] });
    expect(sorted(mem.grantsOf(editable.name, A)!)).toEqual([]);
    expect(sorted(mem.grantsOf(editable.name, B)!)).toEqual(sorted(editable.defaults));
  });
});

describe("RBAC role matrix service", () => {
  let mem: ReturnType<typeof createMemoryRbacStore>;
  let matrix: ReturnType<typeof createRoleMatrixService>;
  let log: ReturnType<typeof createMemoryStore>;
  const manager = actorWith("roles:manage");
  beforeEach(async () => {
    mem = createMemoryRbacStore();
    log = createMemoryStore();
    const model = createRbacModel(mem.store);
    await model.sync([A]);
    matrix = createRoleMatrixService(mem.store, model, log.audit);
  });

  it("audits roles:update with before/after grants, once per changed role", async () => {
    const other = editableRoles[1];
    const unchanged = other ? { [other.name]: [...other.defaults] } : {};
    await matrix.save(manager, { [editable.name]: ["jobs:view", "jobs:create"], ...unchanged });
    const entries = await log.audit.list(A);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ action: "roles:update", resourceType: "role", resourceId: editable.name, actorId: "u" });
    expect(entries[0]!.changes).toEqual({
      permissions: { before: sorted(editable.defaults), after: ["jobs:create", "jobs:view"] },
    });
    // Saving the same grants again changes nothing, so nothing is recorded.
    await matrix.save(manager, { [editable.name]: ["jobs:create", "jobs:view"] });
    expect(await log.audit.list(A)).toHaveLength(1);
  });

  it("records nothing when the save is rejected", async () => {
    await matrix.save(manager, { [editable.name]: [], [lockedRole]: [] }).catch(() => undefined);
    expect(await log.audit.list(A)).toHaveLength(0);
  });

  it("requires roles:manage for get and save", async () => {
    const outsider = actorWith("users:manage", "users:view");
    await expect(matrix.get(outsider)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(matrix.save(outsider, { [editable.name]: [] })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("returns every permission, and every slug for locked roles", async () => {
    const m = await matrix.get(manager);
    expect(m.permissions.map((p) => p.slug)).toEqual(allPermissionSlugs);
    expect(sorted(m.grants[lockedRole]!)).toEqual(sorted(allPermissionSlugs));
  });

  it("saves grants for editable roles", async () => {
    await matrix.save(manager, { [editable.name]: ["jobs:view", "jobs:create"] });
    expect(sorted((await matrix.get(manager)).grants[editable.name]!)).toEqual(["jobs:create", "jobs:view"]);
  });

  it("rejects editing a locked '*' role with 403 and changes nothing", async () => {
    const err = await matrix.save(manager, { [editable.name]: [], [lockedRole]: [] }).catch((e) => e);
    expect(err).toBeInstanceOf(ForbiddenError);
    expect(err.status).toBe(403);
    expect(sorted(mem.grantsOf(editable.name)!)).toEqual(sorted(editable.defaults));
  });

  it("rejects unknown roles and unknown slugs with 400", async () => {
    const badRole = await matrix.save(manager, { WIZARD: ["jobs:view"] }).catch((e) => e);
    expect(badRole).toBeInstanceOf(ValidationError);
    expect(badRole.status).toBe(400);
    const badSlug = await matrix.save(manager, { [editable.name]: ["jobs:teleport"] }).catch((e) => e);
    expect(badSlug).toBeInstanceOf(ValidationError);
    expect(badSlug.status).toBe(400);
  });
});
