import { z } from "zod";
import { diffChanges } from "@/wardstack/audit";
import type { AuthModel, DataStore } from "@/wardstack/contracts";
import { assigneeVisibility } from "@/wardstack/visibility";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/wardstack/errors";
import {
  allPermissionSlugs,
  assertCan,
  defaultRoles,
  isPermissionSlug,
  permissions,
  superRoleNames,
  type Actor,
  type PermissionSlug,
  type RoleDefinition,
} from "@/wardstack/permissions";
import { auditBy, type AuditRecorder } from "@/wardstack/services/audit";
import {
  CONDITION_OPS,
  describeConditions,
  evaluatePolicies,
  isValidCondition,
  type ConditionValue,
  type Primitive,
  type SubjectAttributes,
} from "./evaluator";
import { DEFAULT_SUBJECT, type AbacStore, type NewPolicy, type PolicyRecord } from "./store-contract";

const isSuperRole = (role: string) => superRoleNames.includes(role);
const roleDefinitions = defaultRoles as Record<string, RoleDefinition>;

/** Departments offered in the user form. Any lowercase slug is accepted by the API. */
export const ABAC_DEPARTMENTS = ["operations", "finance", "field"] as const;
export const CLEARANCE_LEVELS = [1, 2, 3, 4, 5] as const;

/** Name of the default policy that gives a role from permissions.config.ts its permissions. */
export const rolePolicyName = (role: string) => `Role: ${role}`;

/**
 * Policies every scope starts with:
 *   - one per role in permissions.config.ts, so `roles` behaves exactly like RBAC
 *     (the "*" role's policy is LOCKED: it cannot be edited, deactivated or deleted);
 *   - one real attribute-based rule, as an example to copy.
 */
export function defaultPolicies(): NewPolicy[] {
  const rolePolicies: NewPolicy[] = Object.entries(roleDefinitions).map(([role, def]) => ({
    name: rolePolicyName(role),
    description: def.description,
    effect: "allow",
    actions: def.permissions === "*" ? "*" : [...def.permissions],
    conditions: [{ field: "roles", op: "includes", value: role }],
    isActive: true,
    locked: def.permissions === "*",
  }));
  const pricing: PermissionSlug = "jobs:edit_pricing";
  return [
    ...rolePolicies,
    {
      name: "Finance can price jobs",
      description: "Attribute-based: people in finance with clearance 3 or higher may set prices.",
      effect: "allow",
      actions: [pricing],
      conditions: [
        { field: "department", op: "eq", value: "finance" },
        { field: "clearanceLevel", op: "gte", value: 3 },
      ],
      isActive: true,
      locked: false,
    },
  ];
}

/** The locked policies in their only allowed form. */
const lockedDefaults = () => defaultPolicies().filter((p) => p.locked);

const sameRule = (a: Pick<NewPolicy, "effect" | "actions" | "conditions" | "isActive">, b: typeof a) =>
  JSON.stringify([a.effect, a.actions, a.conditions, a.isActive]) === JSON.stringify([b.effect, b.actions, b.conditions, b.isActive]);

export interface AbacModelOptions {
  /** Request time for env.* conditions (tests inject a fixed clock). */
  now?: () => Date;
}

/**
 * Attribute-based access control: users have attributes (roles, department,
 * clearance level, custom attributes) per scope, and policies decide which
 * `resource:action` permissions those attributes grant. See ./evaluator.ts.
 */
export function createAbacModel(store: AbacStore, options: AbacModelOptions = {}): AuthModel {
  const now = options.now ?? (() => new Date());

  async function seedDefaults(scope: Parameters<AbacStore["listPolicies"]>[0], existing: PolicyRecord[]) {
    const names = new Set(existing.map((p) => p.name));
    const created: string[] = [];
    for (const p of defaultPolicies()) {
      if (names.has(p.name)) continue;
      await store.createPolicy(scope, p);
      created.push(p.name);
    }
    return created;
  }

  return {
    id: "abac",
    ...assigneeVisibility,

    async getCapabilities(scope, userId) {
      const subject = await store.getSubject(scope, userId);
      if (!subject) return []; // default deny
      // Lock-out protection, as in RBAC: super roles hold everything, and no deny policy applies to them.
      if (subject.roles.some(isSuperRole)) return [...allPermissionSlugs];
      const policies = await store.listPolicies(scope);
      const granted = evaluatePolicies(policies, { subject, now: now() }, allPermissionSlugs);
      return [...granted].filter(isPermissionSlug);
    },

    /**
     * A scope with no policies gets the defaults. After that the Policy Manager
     * owns them: sync only restores locked policies and removes permission slugs
     * that are no longer in permissions.config.ts.
     */
    async sync(scopes) {
      const removed = new Set<string>();
      const rolesCreated = new Set<string>();
      for (const scope of scopes) {
        const existing = await store.listPolicies(scope);
        if (!existing.length) {
          for (const name of await seedDefaults(scope, existing)) {
            const role = Object.keys(roleDefinitions).find((r) => rolePolicyName(r) === name);
            if (role) rolesCreated.add(role);
          }
          continue;
        }
        for (const canonical of lockedDefaults()) {
          const current = existing.find((p) => p.name === canonical.name);
          if (!current) await store.createPolicy(scope, canonical);
          else if (!current.locked || !sameRule(current, canonical)) {
            const { name: _name, ...rule } = canonical;
            await store.updatePolicy(scope, current.id, rule);
          }
        }
        for (const p of existing) {
          if (p.actions === "*") continue;
          const stale = p.actions.filter((a) => !isPermissionSlug(a));
          if (!stale.length) continue;
          stale.forEach((s) => removed.add(s));
          await store.updatePolicy(scope, p.id, { actions: p.actions.filter(isPermissionSlug) });
        }
      }
      return { permissionsUpserted: allPermissionSlugs.length, permissionsRemoved: [...removed], rolesCreated: [...rolesCreated] };
    },

    async initializeScope(scope) {
      await seedDefaults(scope, await store.listPolicies(scope));
    },

    async listRoles() {
      return Object.entries(roleDefinitions)
        .map(([name, def]) => ({ name, description: def.description, locked: isSuperRole(name) }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    async getUserRoles(scope, userId) {
      return (await store.getSubject(scope, userId))?.roles ?? [];
    },

    async setUserRoles(scope, userId, roleNames) {
      await store.setSubject(scope, userId, { roles: [...new Set(roleNames)] });
    },
  };
}

// ---------- Validation (strict: unknown keys are rejected) ----------

const primitive = z.union([z.string().trim().max(100), z.number(), z.boolean()]);

const conditionSchema = z
  .strictObject({
    field: z.string(),
    op: z.enum(CONDITION_OPS),
    value: z.union([primitive, z.array(primitive).min(1).max(50)]),
  })
  .refine(isValidCondition, { message: "Invalid condition: check the field, the operator and the value type." });

const actionsSchema = z.union([
  z.literal("*"),
  z
    .array(z.string())
    .min(1, "Choose at least one permission")
    .max(50)
    .refine((a) => a.every(isPermissionSlug), { message: "Unknown permission" })
    .transform((a) => [...new Set(a)]),
]);

/** Field schemas WITHOUT defaults: an update must only touch the fields it names. */
const description = z
  .string()
  .trim()
  .max(300)
  .nullable()
  .transform((v) => v || null);
const effect = z.enum(["allow", "deny"]);
const conditions = z.array(conditionSchema).max(10);

const createPolicySchema = z.strictObject({
  name: z.string().trim().min(1, "Required").max(100),
  description: description.optional().transform((v) => v ?? null),
  effect,
  actions: actionsSchema,
  conditions: conditions.optional().transform((v) => v ?? []),
  isActive: z
    .boolean()
    .optional()
    .transform((v) => v ?? true),
});

/** Every field optional, none defaulted (a .default() would silently reset fields that were not sent). */
const updatePolicySchema = z
  .strictObject({
    description: description.optional(),
    effect: effect.optional(),
    actions: actionsSchema.optional(),
    conditions: conditions.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Nothing to update." });

const subjectSchema = z
  .strictObject({
    department: z
      .string()
      .trim()
      .toLowerCase()
      .max(50)
      .regex(/^[a-z0-9_-]*$/, "Use lowercase letters, digits, - or _"),
    clearanceLevel: z.number().int().min(1, "1 to 5").max(5, "1 to 5"),
    attributes: z
      .record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/), z.union([z.string().max(100), z.number(), z.boolean()]))
      .refine((r) => Object.keys(r).length <= 20, { message: "At most 20 attributes" }),
  })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), { message: "Nothing to update." });

function fieldErrors(error: z.ZodError): ValidationError {
  const out: Record<string, string> = {};
  for (const i of error.issues) out[i.path.length ? String(i.path[0]) : "_form"] ??= i.message;
  return new ValidationError(out);
}

function parse<T extends z.ZodType>(schema: T, raw: unknown): z.infer<T> {
  const result = schema.safeParse(raw);
  if (!result.success) throw fieldErrors(result.error);
  return result.data;
}

export const parsePolicyInput = (raw: unknown) => parse(createPolicySchema, raw);

const NUMERIC_FIELDS = new Set(["clearanceLevel", "env.hour", "env.weekday"]);

/**
 * Turns a condition value typed in a form into its typed value: numbers for
 * numeric fields and for gte/lte, true/false for booleans, a comma-separated
 * list for "in". The result is still validated by the policy schema.
 */
export function parseConditionValue(field: string, op: string, raw: string): ConditionValue {
  const one = (v: string): Primitive => {
    const t = v.trim();
    if (NUMERIC_FIELDS.has(field) || op === "gte" || op === "lte") return t !== "" && Number.isFinite(Number(t)) ? Number(t) : t;
    if (field.startsWith("attributes.") && (t === "true" || t === "false")) return t === "true";
    if (field.startsWith("attributes.") && t !== "" && Number.isFinite(Number(t))) return Number(t);
    return t;
  };
  return op === "in" ? raw.split(",").map((v) => v.trim()).filter(Boolean).map(one) : one(raw);
}
export const parseSubjectInput = (raw: unknown) => parse(subjectSchema, raw);

// ---------- Policy Manager (admin) ----------

const POLICY_AUDIT_FIELDS = ["name", "effect", "actions", "conditions", "isActive"] as const;
/** Allow-listed, readable form of a policy for the audit log. */
const policyAuditView = (p: Pick<PolicyRecord, (typeof POLICY_AUDIT_FIELDS)[number]>) => ({
  name: p.name,
  effect: p.effect,
  actions: p.actions === "*" ? ["*"] : [...p.actions].sort(),
  conditions: describeConditions(p.conditions),
  isActive: p.isActive,
});

/**
 * Create, change and delete policies in the actor's scope. Needs roles:manage.
 * Locked policies cannot be changed (403). Every change is audited as roles:update.
 */
export function createPolicyService(store: AbacStore, audit: AuditRecorder) {
  async function find(actor: Actor, id: string) {
    const policy = await store.findPolicy(actor.scope, id);
    if (!policy) throw new NotFoundError("Policy not found.");
    return policy;
  }
  function assertUnlocked(policy: PolicyRecord) {
    if (policy.locked) throw new ForbiddenError(undefined, `"${policy.name}" is locked: it always grants every permission and cannot be changed.`);
  }
  async function record(actor: Actor, policy: PolicyRecord, before: PolicyRecord | null, after: PolicyRecord | null) {
    const changes = diffChanges(before ? policyAuditView(before) : null, after ? policyAuditView(after) : null, POLICY_AUDIT_FIELDS);
    if (!changes) return;
    await audit.record(
      actor.scope,
      auditBy(actor, { action: "roles:update", resourceType: "role", resourceId: policy.id, changes: { policy: policy.name, ...changes } }),
    );
  }

  return {
    async list(actor: Actor) {
      assertCan(actor, "roles:manage");
      return {
        policies: await store.listPolicies(actor.scope),
        permissions: allPermissionSlugs.map((slug) => ({ slug, description: permissions[slug] })),
      };
    },

    async create(actor: Actor, raw: unknown): Promise<PolicyRecord> {
      assertCan(actor, "roles:manage");
      const input = parsePolicyInput(raw);
      const existing = await store.listPolicies(actor.scope);
      if (existing.some((p) => p.name.toLowerCase() === input.name.toLowerCase())) {
        throw new ConflictError("A policy with that name already exists.");
      }
      const created = await store.createPolicy(actor.scope, { ...input, locked: false });
      await record(actor, created, null, created);
      return created;
    },

    async update(actor: Actor, id: string, raw: unknown): Promise<PolicyRecord> {
      assertCan(actor, "roles:manage");
      const policy = await find(actor, id);
      assertUnlocked(policy);
      const patch = parse(updatePolicySchema, raw);
      const updated = await store.updatePolicy(actor.scope, id, patch);
      if (!updated) throw new NotFoundError("Policy not found.");
      await record(actor, updated, policy, updated);
      return updated;
    },

    async remove(actor: Actor, id: string): Promise<void> {
      assertCan(actor, "roles:manage");
      const policy = await find(actor, id);
      assertUnlocked(policy);
      if (!(await store.deletePolicy(actor.scope, id))) throw new NotFoundError("Policy not found.");
      await record(actor, policy, policy, null);
    },
  };
}

// ---------- Subject attributes (per user, per scope) ----------

const SUBJECT_AUDIT_FIELDS = ["department", "clearanceLevel", "attributes"] as const;

/**
 * A user's ABAC attributes in the actor's scope. Reading needs users:view,
 * changing needs users:manage. Nobody can change their own attributes (that
 * would let them grant themselves permissions). Changes are audited as user:update.
 */
export function createSubjectAttributeService(store: AbacStore, members: Pick<DataStore["members"], "get">, audit: AuditRecorder) {
  async function current(actor: Actor, userId: string): Promise<SubjectAttributes> {
    if (!(await members.get(actor.scope, userId))) throw new NotFoundError("User not found.");
    const s = await store.getSubject(actor.scope, userId);
    return s ? { ...s, attributes: { ...s.attributes } } : { ...DEFAULT_SUBJECT, roles: [], attributes: {} };
  }

  return {
    async get(actor: Actor, userId: string): Promise<SubjectAttributes> {
      assertCan(actor, "users:view");
      return current(actor, userId);
    },

    async update(actor: Actor, userId: string, raw: unknown): Promise<SubjectAttributes> {
      assertCan(actor, "users:manage");
      if (userId === actor.userId) throw new ForbiddenError(undefined, "You cannot change your own attributes.");
      const input = parseSubjectInput(raw);
      const before = await current(actor, userId);
      await store.setSubject(actor.scope, userId, input);
      const after: SubjectAttributes = { ...before, ...input };
      const changes = diffChanges(before, after, SUBJECT_AUDIT_FIELDS);
      if (changes) {
        await audit.record(actor.scope, auditBy(actor, { action: "user:update", resourceType: "user", resourceId: userId, changes }));
      }
      return after;
    },
  };
}
