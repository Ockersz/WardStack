/**
 * ABAC Policy Decision Point. Pure TypeScript with no imports: it can be
 * tested exhaustively and reused by any framework or database.
 *
 * Rules (NIST SP 800-162 style):
 *   - Default deny: an action is granted only if an ACTIVE "allow" policy matches.
 *   - Deny overrides allow: a matching ACTIVE "deny" policy removes the action.
 *   - Conditions in one policy are combined with AND. No conditions = matches everyone.
 *   - Fail closed, never throw: a malformed "allow" grants nothing; a malformed
 *     "deny" still denies (its actions, or every action if those are malformed too).
 *   - A missing attribute never matches (not even `neq`).
 */

export type PolicyEffect = "allow" | "deny";
export const CONDITION_OPS = ["eq", "neq", "gte", "lte", "in", "includes"] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];
export type Primitive = string | number | boolean;
export type ConditionValue = Primitive | Primitive[];

export interface PolicyCondition {
  field: string;
  op: ConditionOp;
  value: ConditionValue;
}

export interface PolicyRule {
  effect: PolicyEffect;
  /** "*" = every action. */
  actions: "*" | readonly string[];
  conditions: readonly PolicyCondition[];
  isActive: boolean;
}

export interface SubjectAttributes {
  roles: string[];
  department: string;
  /** 1 (lowest) to 5 (highest). */
  clearanceLevel: number;
  /** Extensible attributes, addressed as `attributes.<key>`. */
  attributes: Record<string, Primitive>;
}

export interface EvaluationContext {
  subject: SubjectAttributes;
  /** Request time. Exposed as env.hour (0-23) and env.weekday (0 = Sunday), in UTC. */
  now: Date;
}

/** Fields a condition may read. `attributes.<key>` reads the extensible attributes. */
export const CONDITION_FIELDS = ["roles", "department", "clearanceLevel", "env.hour", "env.weekday"] as const;
const ATTRIBUTE_FIELD = /^attributes\.[A-Za-z][A-Za-z0-9_]{0,39}$/;

export function isConditionField(field: unknown): field is string {
  return typeof field === "string" && ((CONDITION_FIELDS as readonly string[]).includes(field) || ATTRIBUTE_FIELD.test(field));
}

const isPrimitive = (v: unknown): v is Primitive =>
  typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Is the condition well-formed (field known, operator known, value of the right shape)? */
export function isValidCondition(c: unknown): c is PolicyCondition {
  if (typeof c !== "object" || c === null || Array.isArray(c)) return false;
  const { field, op, value } = c as Record<string, unknown>;
  if (!isConditionField(field)) return false;
  switch (op) {
    case "eq":
    case "neq":
    case "includes":
      return isPrimitive(value);
    case "gte":
    case "lte":
      return isNumber(value);
    case "in":
      return Array.isArray(value) && value.length > 0 && value.length <= 50 && value.every(isPrimitive);
    default:
      return false;
  }
}

const MISSING = Symbol("missing");

function read(field: string, ctx: EvaluationContext): unknown {
  const s = ctx.subject;
  switch (field) {
    case "roles":
      return s.roles;
    case "department":
      return s.department;
    case "clearanceLevel":
      return s.clearanceLevel;
    case "env.hour":
      return ctx.now.getUTCHours();
    case "env.weekday":
      return ctx.now.getUTCDay();
  }
  const key = field.slice("attributes.".length);
  // Own properties only: "attributes.constructor" or "__proto__" never resolve.
  return s.attributes && Object.prototype.hasOwnProperty.call(s.attributes, key) ? s.attributes[key] : MISSING;
}

function test(c: PolicyCondition, ctx: EvaluationContext): boolean {
  const actual = read(c.field, ctx);
  if (actual === MISSING || actual === undefined || actual === null) return false;
  switch (c.op) {
    case "eq":
      return isPrimitive(actual) && actual === c.value;
    case "neq":
      return isPrimitive(actual) && actual !== c.value;
    case "gte":
      return isNumber(actual) && actual >= (c.value as number);
    case "lte":
      return isNumber(actual) && actual <= (c.value as number);
    case "in":
      return isPrimitive(actual) && (c.value as Primitive[]).includes(actual);
    case "includes":
      return Array.isArray(actual) && actual.includes(c.value);
  }
}

type Match = "match" | "no-match" | "malformed";

function matchConditions(conditions: unknown, ctx: EvaluationContext): Match {
  if (!Array.isArray(conditions)) return "malformed";
  if (!conditions.every(isValidCondition)) return "malformed";
  return conditions.every((c) => test(c, ctx)) ? "match" : "no-match";
}

/** Actions named by a policy, restricted to known ones. null if malformed. */
function resolveActions(actions: unknown, allActions: readonly string[]): string[] | null {
  if (actions === "*") return [...allActions];
  if (!Array.isArray(actions) || !actions.every((a) => typeof a === "string")) return null;
  return actions.filter((a) => allActions.includes(a));
}

/**
 * The actions this context may perform. `policies` may come straight from
 * storage: anything malformed is handled fail-closed, nothing throws.
 */
export function evaluatePolicies(policies: unknown, ctx: EvaluationContext, allActions: readonly string[]): Set<string> {
  const allowed = new Set<string>();
  const denied = new Set<string>();
  if (!Array.isArray(policies)) return allowed;
  for (const raw of policies as unknown[]) {
    if (typeof raw !== "object" || raw === null) continue;
    const p = raw as Partial<Record<keyof PolicyRule, unknown>>;
    if (p.isActive !== true) continue;
    const match = matchConditions(p.conditions, ctx);
    const actions = resolveActions(p.actions, allActions);
    if (p.effect === "allow") {
      if (match === "match" && actions) actions.forEach((a) => allowed.add(a));
    } else if (p.effect === "deny") {
      // A broken deny rule must not open access: treat it as matching, and as
      // covering every action if its action list is broken too.
      if (match !== "no-match") (actions ?? allActions).forEach((a) => denied.add(a));
    }
  }
  for (const a of denied) allowed.delete(a);
  return allowed;
}

/** Human-readable conditions, for the policy list and the audit log. */
export function describeConditions(conditions: readonly PolicyCondition[]): string {
  if (!conditions.length) return "everyone";
  const symbol: Record<ConditionOp, string> = { eq: "=", neq: "≠", gte: "≥", lte: "≤", in: "in", includes: "includes" };
  return conditions
    .map((c) => `${c.field} ${symbol[c.op] ?? c.op} ${Array.isArray(c.value) ? `[${c.value.join(", ")}]` : String(c.value)}`)
    .join(" AND ");
}
