import { beforeEach, describe, expect, it } from "vitest";
import { organizationIdOf, scopeFor, scopeKey, TENANCY, type TenantScope } from "@/tenancy/scope";
import { ConflictError, ForbiddenError, NotFoundError, TenantScopeError, ValidationError } from "@/wardstack/errors";
import { allPermissionSlugs, defaultRoles, superRoleNames, type Actor, type PermissionSlug, type RoleDefinition } from "@/wardstack/permissions";
import { createMemoryStore } from "@/wardstack/testing/memory-store";
import { evaluatePolicies, type EvaluationContext, type PolicyCondition, type SubjectAttributes } from "./evaluator";
import { createAbacModel, createPolicyService, createSubjectAttributeService, defaultPolicies, parseConditionValue, rolePolicyName } from "./model";
import { DEFAULT_SUBJECT, type AbacStore, type PolicyRecord } from "./store-contract";

/** In-memory AbacStore with the same semantics as the SQL implementations (scoped, fail closed, unique names per scope). */
function createMemoryAbacStore() {
  const policies: (PolicyRecord & { _scope: string })[] = [];
  const subjects = new Map<string, SubjectAttributes>();
  let seq = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
  const k = (scope: TenantScope, id: string) => `${scopeKey(scope)}|${id}`;
  const strip = ({ _scope, ...p }: PolicyRecord & { _scope: string }): PolicyRecord => structuredClone(p);
  const find = (scope: TenantScope, id: string) => policies.find((p) => p.id === id && p._scope === scopeKey(scope));

  const store: AbacStore = {
    async listPolicies(scope) {
      const key = scopeKey(scope);
      return policies.filter((p) => p._scope === key).map(strip);
    },
    async findPolicy(scope, id) {
      const p = find(scope, id);
      return p ? strip(p) : null;
    },
    async createPolicy(scope, policy) {
      const key = scopeKey(scope);
      if (policies.some((p) => p._scope === key && p.name === policy.name)) throw new Error("unique violation");
      const now = new Date();
      const row = { ...structuredClone(policy), id: uuid(), createdAt: now, updatedAt: now, _scope: key };
      policies.push(row);
      return strip(row);
    },
    async updatePolicy(scope, id, patch) {
      const p = find(scope, id);
      if (!p) return null;
      Object.assign(p, structuredClone(Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))), { updatedAt: new Date() });
      return strip(p);
    },
    async deletePolicy(scope, id) {
      const p = find(scope, id);
      if (!p) return false;
      policies.splice(policies.indexOf(p), 1);
      return true;
    },
    async getSubject(scope, userId) {
      const s = subjects.get(k(scope, userId));
      return s ? structuredClone(s) : null;
    },
    async setSubject(scope, userId, patch) {
      const key = k(scope, userId);
      const current = subjects.get(key) ?? structuredClone(DEFAULT_SUBJECT);
      subjects.set(key, { ...current, ...structuredClone(Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))) });
    },
  };
  return { store, policies };
}

/** Two scopes. In single-tenant projects both map to the one implicit scope. */
const A = scopeFor("org-a");
const B = scopeFor("org-b");
const roleDefs = defaultRoles as Record<string, RoleDefinition>;
const superRole = superRoleNames[0]!;
const editableRoles = Object.entries(roleDefs).filter(([, d]) => d.permissions !== "*");
const sorted = (xs: Iterable<string>) => [...xs].sort();

const actorWith = (scope: TenantScope, ...caps: PermissionSlug[]): Actor => ({
  userId: "admin-user",
  email: "admin@t.dev",
  name: "Admin",
  scope,
  organizationId: organizationIdOf(scope),
  roles: [],
  capabilities: new Set(caps),
  tokenVersion: 0,
});

// ---------- The pure evaluator ----------

describe("ABAC evaluator", () => {
  const ACTIONS = ["a:read", "a:write", "a:delete"];
  const subject: SubjectAttributes = {
    roles: ["CLERK", "AUDITOR"],
    department: "finance",
    clearanceLevel: 3,
    attributes: { region: "north", contractor: false, seniority: 7 },
  };
  const ctx: EvaluationContext = { subject, now: new Date("2026-01-05T10:30:00Z") }; // Monday, 10:30 UTC
  const allow = (conditions: unknown, actions: unknown = ["a:read"]) => ({ effect: "allow", actions, conditions, isActive: true });
  const deny = (conditions: unknown, actions: unknown = ["a:read"]) => ({ effect: "deny", actions, conditions, isActive: true });
  const grants = (...policies: unknown[]) => sorted(evaluatePolicies(policies, ctx, ACTIONS));
  const matches = (c: PolicyCondition) => grants(allow([c])).includes("a:read");

  it("denies by default", () => {
    expect(grants()).toEqual([]);
    expect(grants(allow([{ field: "department", op: "eq", value: "sales" }]))).toEqual([]);
  });

  it("supports eq, neq, gte, lte, in and includes", () => {
    expect(matches({ field: "department", op: "eq", value: "finance" })).toBe(true);
    expect(matches({ field: "department", op: "eq", value: "Finance" })).toBe(false);
    expect(matches({ field: "department", op: "neq", value: "sales" })).toBe(true);
    expect(matches({ field: "department", op: "neq", value: "finance" })).toBe(false);
    expect(matches({ field: "clearanceLevel", op: "gte", value: 3 })).toBe(true);
    expect(matches({ field: "clearanceLevel", op: "gte", value: 4 })).toBe(false);
    expect(matches({ field: "clearanceLevel", op: "lte", value: 3 })).toBe(true);
    expect(matches({ field: "clearanceLevel", op: "lte", value: 2 })).toBe(false);
    expect(matches({ field: "department", op: "in", value: ["ops", "finance"] })).toBe(true);
    expect(matches({ field: "department", op: "in", value: ["ops", "field"] })).toBe(false);
    expect(matches({ field: "roles", op: "includes", value: "AUDITOR" })).toBe(true);
    expect(matches({ field: "roles", op: "includes", value: "OWNER" })).toBe(false);
    expect(matches({ field: "attributes.region", op: "eq", value: "north" })).toBe(true);
    expect(matches({ field: "attributes.contractor", op: "eq", value: false })).toBe(true);
    expect(matches({ field: "attributes.seniority", op: "gte", value: 5 })).toBe(true);
    expect(matches({ field: "env.weekday", op: "in", value: [1, 2, 3, 4, 5] })).toBe(true);
    expect(matches({ field: "env.hour", op: "gte", value: 11 })).toBe(false);
  });

  it("combines the conditions of one policy with AND", () => {
    const finance = { field: "department", op: "eq", value: "finance" };
    expect(grants(allow([finance, { field: "clearanceLevel", op: "gte", value: 3 }]))).toEqual(["a:read"]);
    expect(grants(allow([finance, { field: "clearanceLevel", op: "gte", value: 4 }]))).toEqual([]);
    expect(grants(allow([]))).toEqual(["a:read"]); // no conditions: everyone
  });

  it("deny overrides allow, whatever the order", () => {
    const everyone = allow([], "*");
    const noDelete = deny([{ field: "attributes.contractor", op: "eq", value: false }], ["a:delete"]);
    expect(grants(everyone, noDelete)).toEqual(["a:read", "a:write"]);
    expect(grants(noDelete, everyone)).toEqual(["a:read", "a:write"]);
    expect(grants(everyone, deny([{ field: "department", op: "eq", value: "sales" }], ["a:delete"]))).toEqual(ACTIONS.slice().sort());
  });

  it("ignores inactive policies (allow and deny)", () => {
    expect(grants({ ...allow([]), isActive: false })).toEqual([]);
    expect(grants(allow([]), { ...deny([]), isActive: false })).toEqual(["a:read"]);
  });

  it("a missing attribute never matches, not even neq", () => {
    expect(matches({ field: "attributes.unknown", op: "neq", value: "x" })).toBe(false);
    expect(matches({ field: "attributes.constructor", op: "neq", value: "x" })).toBe(false);
    expect(matches({ field: "attributes.__proto__", op: "neq", value: "x" } as PolicyCondition)).toBe(false);
  });

  it("fails closed on malformed data and never throws", () => {
    const broken: unknown[] = [
      { field: "salary", op: "eq", value: 1 }, // unknown field
      { field: "department", op: "like", value: "fin%" }, // unknown operator
      { field: "clearanceLevel", op: "gte", value: "3" }, // gte needs a number
      { field: "department", op: "in", value: "finance" }, // in needs a list
      { field: "department", op: "in", value: [] },
      { field: "department", op: "eq", value: { $ne: null } }, // object injection
      null,
      "department = finance",
    ];
    for (const c of broken) expect(grants(allow([c])), JSON.stringify(c)).toEqual([]);
    expect(grants(allow("not-a-list"))).toEqual([]);
    expect(grants(allow([], "a:read"))).toEqual([]); // actions must be "*" or a list
    expect(grants({ effect: "maybe", actions: "*", conditions: [], isActive: true })).toEqual([]);
    expect(grants({ ...allow([]), isActive: "yes" })).toEqual([]);
    for (const garbage of [null, undefined, 42, "x", {}, [null, 1, "x"]]) {
      expect(() => evaluatePolicies(garbage, ctx, ACTIONS)).not.toThrow();
      expect(evaluatePolicies(garbage, ctx, ACTIONS).size).toBe(0);
    }
  });

  it("a malformed deny still denies (its actions, or everything)", () => {
    const everyone = allow([], "*");
    expect(grants(everyone, deny([{ field: "department", op: "like", value: "x" }], ["a:write"]))).toEqual(["a:delete", "a:read"]);
    expect(grants(everyone, deny([], "garbage"))).toEqual([]);
  });

  it("only grants known actions", () => {
    expect(grants(allow([], ["a:read", "root:everything"]))).toEqual(["a:read"]);
  });
});

// ---------- The AuthModel ----------

describe("ABAC model", () => {
  let mem: ReturnType<typeof createMemoryAbacStore>;
  let model: ReturnType<typeof createAbacModel>;
  beforeEach(async () => {
    mem = createMemoryAbacStore();
    model = createAbacModel(mem.store);
    await model.sync([A]);
  });

  it("default-denies users with no attributes or no matching policy", async () => {
    expect(await model.getCapabilities(A, "nobody")).toEqual([]);
    await mem.store.setSubject(A, "u", { roles: [] });
    expect(await model.getCapabilities(A, "u")).toEqual([]);
  });

  it("the default policies reproduce every role in permissions.config.ts", async () => {
    for (const [role, def] of Object.entries(roleDefs)) {
      await model.setUserRoles(A, `user-${role}`, [role]);
      const expected = def.permissions === "*" ? allPermissionSlugs : def.permissions;
      expect(sorted(await model.getCapabilities(A, `user-${role}`)), role).toEqual(sorted(expected));
    }
  });

  it("grants by attributes: finance with clearance >= 3 may edit pricing", async () => {
    const [role, def] = editableRoles.find(([, d]) => !(d.permissions as readonly string[]).includes("jobs:edit_pricing"))!;
    await model.setUserRoles(A, "u", [role]);
    expect(await model.getCapabilities(A, "u")).not.toContain("jobs:edit_pricing");
    await mem.store.setSubject(A, "u", { department: "finance", clearanceLevel: 2 });
    expect(await model.getCapabilities(A, "u")).not.toContain("jobs:edit_pricing");
    await mem.store.setSubject(A, "u", { clearanceLevel: 3 });
    expect(sorted(await model.getCapabilities(A, "u"))).toEqual(sorted([...(def.permissions as readonly string[]), "jobs:edit_pricing"]));
  });

  it("a deny policy removes a permission granted by a role policy", async () => {
    const [role, def] = editableRoles[0]!;
    const slug = (def.permissions as readonly PermissionSlug[])[0]!;
    await model.setUserRoles(A, "u", [role]);
    await mem.store.createPolicy(A, {
      name: "No night shifts",
      description: null,
      effect: "deny",
      actions: [slug],
      conditions: [{ field: "roles", op: "includes", value: role }],
      isActive: true,
      locked: false,
    });
    expect(await model.getCapabilities(A, "u")).not.toContain(slug);
  });

  it("super roles keep every permission, even against a deny-all policy (lock-out protection)", async () => {
    await model.setUserRoles(A, "boss", [superRole]);
    await mem.store.createPolicy(A, { name: "Deny all", description: null, effect: "deny", actions: "*", conditions: [], isActive: true, locked: false });
    expect(sorted(await model.getCapabilities(A, "boss"))).toEqual(sorted(allPermissionSlugs));
  });

  it("env.* conditions use the request time", async () => {
    const [role] = editableRoles[0]!;
    const at = (iso: string) => createAbacModel(mem.store, { now: () => new Date(iso) });
    await model.setUserRoles(A, "u", [role]);
    await mem.store.createPolicy(A, {
      name: "Office hours only",
      description: null,
      effect: "deny",
      actions: "*",
      conditions: [{ field: "env.hour", op: "gte", value: 18 }],
      isActive: true,
      locked: false,
    });
    expect((await at("2026-01-05T09:00:00Z").getCapabilities(A, "u")).length).toBeGreaterThan(0);
    expect(await at("2026-01-05T19:00:00Z").getCapabilities(A, "u")).toEqual([]);
  });

  it("sync is idempotent, restores locked policies and never resurrects deleted ones", async () => {
    const count = (await mem.store.listPolicies(A)).length;
    expect(count).toBe(defaultPolicies().length);
    await model.sync([A]);
    expect((await mem.store.listPolicies(A)).length).toBe(count);

    const policies = await mem.store.listPolicies(A);
    const locked = policies.find((p) => p.locked)!;
    const other = policies.find((p) => !p.locked)!;
    await mem.store.updatePolicy(A, locked.id, { isActive: false, actions: [] }); // tampered directly in the database
    await mem.store.deletePolicy(A, other.id);
    await model.sync([A]);
    const after = await mem.store.listPolicies(A);
    expect(after.find((p) => p.id === locked.id)).toMatchObject({ isActive: true, actions: "*", locked: true });
    expect(after.find((p) => p.name === other.name)).toBeUndefined();
  });

  it("sync removes permission slugs that are no longer in permissions.config.ts", async () => {
    const p = (await mem.store.listPolicies(A)).find((x) => Array.isArray(x.actions))!;
    await mem.store.updatePolicy(A, p.id, { actions: [...(p.actions as string[]), "legacy:thing"] });
    const report = await model.sync([A]);
    expect(report.permissionsRemoved).toEqual(["legacy:thing"]);
    expect((await mem.store.findPolicy(A, p.id))!.actions).not.toContain("legacy:thing");
  });

  it("lists the roles of permissions.config.ts; super roles are locked", async () => {
    const roles = await model.listRoles();
    expect(sorted(roles.map((r) => r.name))).toEqual(sorted(Object.keys(roleDefs)));
    expect(roles.find((r) => r.name === superRole)!.locked).toBe(true);
  });

  it("setUserRoles keeps the other attributes", async () => {
    await mem.store.setSubject(A, "u", { department: "field", clearanceLevel: 4 });
    await model.setUserRoles(A, "u", [superRole, superRole]);
    expect(await mem.store.getSubject(A, "u")).toMatchObject({ roles: [superRole], department: "field", clearanceLevel: 4 });
  });

  it("fails closed on a missing scope", async () => {
    const missing = (TENANCY === "multi" ? {} : undefined) as unknown as TenantScope;
    await expect(model.getCapabilities(missing, "u")).rejects.toBeInstanceOf(TenantScopeError);
    await expect(mem.store.listPolicies(missing)).rejects.toBeInstanceOf(TenantScopeError);
  });
});

describe.runIf(TENANCY === "multi")("ABAC across organizations", () => {
  it("policies and attributes of one organization never apply in another", async () => {
    const mem = createMemoryAbacStore();
    const model = createAbacModel(mem.store);
    await model.initializeScope(A);
    await model.initializeScope(B);
    const [role, def] = editableRoles[0]!;
    await model.setUserRoles(A, "u", [role]);
    await model.setUserRoles(B, "u", [role]);
    await mem.store.setSubject(A, "u", { department: "finance", clearanceLevel: 5 });

    // Org A only: a deny policy and the finance attributes.
    const service = createPolicyService(mem.store, createMemoryStore().audit);
    const slug = (def.permissions as readonly PermissionSlug[])[0]!;
    await service.create(actorWith(A, "roles:manage"), { name: "Deny in A", effect: "deny", actions: [slug], conditions: [] });

    const inA = await model.getCapabilities(A, "u");
    const inB = await model.getCapabilities(B, "u");
    expect(inA).not.toContain(slug);
    expect(inA).toContain("jobs:edit_pricing");
    expect(sorted(inB)).toEqual(sorted(def.permissions as readonly string[]));
    expect(await mem.store.getSubject(B, "u")).toMatchObject({ department: "", clearanceLevel: 1 });
    expect((await service.list(actorWith(B, "roles:manage"))).policies.map((p) => p.name)).not.toContain("Deny in A");

    // A policy id from A is "not found" from B.
    const denyInA = (await mem.store.listPolicies(A)).find((p) => p.name === "Deny in A")!;
    await expect(service.remove(actorWith(B, "roles:manage"), denyInA.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

// ---------- Policy Manager ----------

describe("ABAC policy service", () => {
  let mem: ReturnType<typeof createMemoryAbacStore>;
  let log: ReturnType<typeof createMemoryStore>;
  let service: ReturnType<typeof createPolicyService>;
  const manager = actorWith(A, "roles:manage");
  const valid = {
    name: "Contractors cannot approve",
    effect: "deny",
    actions: ["jobs:approve"],
    conditions: [{ field: "attributes.contractor", op: "eq", value: true }],
  };
  beforeEach(async () => {
    mem = createMemoryAbacStore();
    log = createMemoryStore();
    await createAbacModel(mem.store).sync([A]);
    service = createPolicyService(mem.store, log.audit);
  });

  it("requires roles:manage", async () => {
    const outsider = actorWith(A, "users:manage", "users:view");
    await expect(service.list(outsider)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(service.create(outsider, valid)).rejects.toBeInstanceOf(ForbiddenError);
    const any = (await mem.store.listPolicies(A)).find((p) => !p.locked)!;
    await expect(service.update(outsider, any.id, { isActive: false })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(service.remove(outsider, any.id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("creates, updates and deletes policies", async () => {
    const created = await service.create(manager, valid);
    expect(created).toMatchObject({ name: valid.name, effect: "deny", actions: ["jobs:approve"], isActive: true, locked: false, description: null });
    const updated = await service.update(manager, created.id, { isActive: false, actions: "*" });
    expect(updated).toMatchObject({ isActive: false, actions: "*" });
    // Regression: fields not sent are untouched (a schema default once reset conditions to [] = "everyone").
    expect(updated.conditions).toEqual(valid.conditions);
    expect(updated.effect).toBe("deny");
    await service.remove(manager, created.id);
    expect(await mem.store.findPolicy(A, created.id)).toBeNull();
  });

  it("the locked super-role policy cannot be edited, deactivated or deleted (403)", async () => {
    const locked = (await mem.store.listPolicies(A)).find((p) => p.locked)!;
    expect(locked.name).toBe(rolePolicyName(superRole));
    for (const attempt of [
      () => service.update(manager, locked.id, { isActive: false }),
      () => service.update(manager, locked.id, { conditions: [] }),
      () => service.remove(manager, locked.id),
    ]) {
      const err = await attempt().catch((e) => e);
      expect(err).toBeInstanceOf(ForbiddenError);
      expect(err.status).toBe(403);
    }
    expect(await mem.store.findPolicy(A, locked.id)).toMatchObject({ isActive: true, actions: "*" });
  });

  it("rejects invalid input with 400 (strict schema)", async () => {
    const bad: unknown[] = [
      { ...valid, name: "" },
      { ...valid, effect: "maybe" },
      { ...valid, actions: [] },
      { ...valid, actions: ["jobs:teleport"] },
      { ...valid, conditions: [{ field: "salary", op: "eq", value: 1 }] },
      { ...valid, conditions: [{ field: "clearanceLevel", op: "gte", value: "high" }] },
      { ...valid, conditions: [{ field: "department", op: "like", value: "x" }] },
      { ...valid, locked: true }, // nobody can create a locked policy
      { ...valid, extra: 1 },
    ];
    for (const raw of bad) {
      const err = await service.create(manager, raw).catch((e) => e);
      expect(err, JSON.stringify(raw)).toBeInstanceOf(ValidationError);
      expect(err.status).toBe(400);
    }
    const one = (await mem.store.listPolicies(A)).find((p) => !p.locked)!;
    await expect(service.update(manager, one.id, {})).rejects.toBeInstanceOf(ValidationError);
    await expect(service.update(manager, one.id, { name: "renamed" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects a duplicate name (409) and unknown ids (404)", async () => {
    await service.create(manager, valid);
    await expect(service.create(manager, { ...valid, name: valid.name.toUpperCase() })).rejects.toBeInstanceOf(ConflictError);
    await expect(service.update(manager, "not-a-real-id", { isActive: false })).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.remove(manager, "not-a-real-id")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("audits create, update and delete as roles:update with readable diffs", async () => {
    const created = await service.create(manager, valid);
    await service.update(manager, created.id, { isActive: false });
    await service.remove(manager, created.id);
    const [removed, updated, added] = await log.audit.list(A);
    expect(added).toMatchObject({ action: "roles:update", resourceType: "role", resourceId: created.id, actorId: "admin-user" });
    expect(added!.changes).toMatchObject({
      policy: valid.name,
      effect: { before: null, after: "deny" },
      actions: { before: null, after: ["jobs:approve"] },
      conditions: { before: null, after: "attributes.contractor = true" },
    });
    expect(updated!.changes).toEqual({ policy: valid.name, isActive: { before: true, after: false } });
    expect(removed!.changes).toMatchObject({ policy: valid.name, name: { before: valid.name, after: null } });
  });

  it("records nothing when a change is rejected", async () => {
    const locked = (await mem.store.listPolicies(A)).find((p) => p.locked)!;
    await service.remove(manager, locked.id).catch(() => undefined);
    await service.create(manager, { ...valid, effect: "maybe" }).catch(() => undefined);
    expect(await log.audit.list(A)).toEqual([]);
  });

  it("parses condition values typed in a form", () => {
    expect(parseConditionValue("clearanceLevel", "gte", " 3 ")).toBe(3);
    expect(parseConditionValue("department", "in", "ops, finance,,")).toEqual(["ops", "finance"]);
    expect(parseConditionValue("attributes.contractor", "eq", "true")).toBe(true);
    expect(parseConditionValue("department", "eq", "42")).toBe("42");
    expect(parseConditionValue("env.weekday", "in", "1,2")).toEqual([1, 2]);
  });
});

// ---------- Subject attributes ----------

describe("ABAC subject attributes", () => {
  let mem: ReturnType<typeof createMemoryAbacStore>;
  let log: ReturnType<typeof createMemoryStore>;
  let service: ReturnType<typeof createSubjectAttributeService>;
  const admin = actorWith(A, "users:manage", "users:view");
  const members = { get: async (scope: TenantScope, id: string) => (scopeKey(scope) === scopeKey(A) && id !== "stranger" ? ({ id } as never) : null) };
  beforeEach(() => {
    mem = createMemoryAbacStore();
    log = createMemoryStore();
    service = createSubjectAttributeService(mem.store, members, log.audit);
  });

  it("reads defaults, updates, and audits the change as user:update", async () => {
    expect(await service.get(admin, "u")).toEqual({ roles: [], department: "", clearanceLevel: 1, attributes: {} });
    await service.update(admin, "u", { department: "Finance ", clearanceLevel: 4 });
    expect(await service.get(admin, "u")).toMatchObject({ department: "finance", clearanceLevel: 4 });
    const [entry] = await log.audit.list(A);
    expect(entry).toMatchObject({ action: "user:update", resourceType: "user", resourceId: "u" });
    expect(entry!.changes).toEqual({ department: { before: "", after: "finance" }, clearanceLevel: { before: 1, after: 4 } });
    await service.update(admin, "u", { clearanceLevel: 4 }); // unchanged: not audited
    expect(await log.audit.list(A)).toHaveLength(1);
  });

  it("nobody can change their own attributes (no self-escalation)", async () => {
    await expect(service.update(admin, admin.userId, { clearanceLevel: 5 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("needs users:manage to change and users:view to read", async () => {
    await expect(service.update(actorWith(A, "users:view"), "u", { clearanceLevel: 2 })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(service.get(actorWith(A, "jobs:view"), "u")).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("people outside the organization are not found (404)", async () => {
    await expect(service.get(admin, "stranger")).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.update(admin, "stranger", { clearanceLevel: 2 })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("validates strictly", async () => {
    for (const raw of [{ clearanceLevel: 9 }, { clearanceLevel: 2.5 }, { department: "Fin ance!" }, {}, { roles: ["ADMIN"] }]) {
      await expect(service.update(admin, "u", raw), JSON.stringify(raw)).rejects.toBeInstanceOf(ValidationError);
    }
  });
});
