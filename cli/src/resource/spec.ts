/**
 * `create-wardstack add resource` input: resource names, the field spec and
 * statuses. Pure functions (tested in cli/test/add.test.ts).
 */

export const FIELD_TYPES = ["text", "longtext", "number", "money", "date", "boolean"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldSpec {
  /** camelCase property name. */
  name: string;
  type: FieldType;
  /** Optional fields store null when empty. Guarded fields are always optional; booleans never are (they default to false). */
  optional: boolean;
  /** Needs its own permission, `<resource>:edit_<column>`. */
  guarded: boolean;
}

export interface ResourceSpec {
  /** Plural, lower-case, dashes: the URL, the permission prefix and the folder. */
  name: string;
  /** Singular of `name`: the record type and the audit resource type. */
  singular: string;
  /** "Work orders" */
  label: string;
  /** "Work order" */
  singularLabel: string;
  fields: FieldSpec[];
  /** Allowed status values (the first is the initial one), or null for no status. */
  statuses: string[] | null;
  assignee: boolean;
}

/** Names the app already uses for routes, tables or registries. */
const RESERVED_RESOURCES = new Set([
  "add", "admin", "api", "app", "audit", "audit-logs", "auth", "jobs", "job", "login", "logout", "members", "organizations",
  "organization-members", "permissions", "resources", "role-permissions", "roles", "sessions", "teams", "user-roles", "users",
  "forbidden", "new", "abac-policies", "abac-subjects", "rebac-teams", "rebac-tuples",
]);

/** Folders and modules of the framework adapters: a resource's plural is a folder next to them (src/app/<name>, src/routes/_app/<name>). */
const RESERVED_PATHS = new Set([
  "app-shell", "color-mode", "head", "index", "layout", "nav", "navigation", "not-found", "org-switch", "org-switcher", "page", "shell",
]);

/** Columns every resource has, or that the generator adds itself. */
const RESERVED_FIELDS = new Set(["id", "status", "assigneeId", "createdById", "createdAt", "updatedAt", "organizationId"]);

const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const FIELD = /^[a-z][a-zA-Z0-9]*$/;
const STATUS = /^[a-z][a-z0-9_]*$/;

/** Checks a resource's plural name, or (`singular`) its singular, which names no folder. */
export function validateResourceName(name: string, singular = false): string | undefined {
  if (!NAME.test(name)) return "Use lower-case letters, digits and dashes, starting with a letter (e.g. invoices, work-orders).";
  if (name.length > 40) return "Use at most 40 characters.";
  if (RESERVED_RESOURCES.has(name) || (!singular && RESERVED_PATHS.has(name))) return `"${name}" is already used by the app. Choose another name.`;
  return undefined;
}

/** invoices -> invoice, categories -> category, boxes -> box, staff -> staff (the caller asks for --singular). */
export function singularOf(plural: string): string {
  const parts = plural.split("-");
  const last = parts.pop()!;
  const one = /ies$/.test(last)
    ? last.replace(/ies$/, "y")
    : /(ss|x|z|ch|sh)es$/.test(last)
      ? last.replace(/es$/, "")
      : /[^s]s$/.test(last)
        ? last.slice(0, -1)
        : last;
  return [...parts, one].join("-");
}

/** "work-orders" -> "Work orders" */
export function labelOf(kebab: string): string {
  const words = kebab.split("-").join(" ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "dueDate" -> "Due date" */
export function fieldLabel(name: string): string {
  const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "dueDate" -> "due_date" */
export function snake(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/-/g, "_").toLowerCase();
}

/** "work-orders" -> "workOrders" */
export function camel(kebab: string): string {
  return kebab.replace(/-([a-z0-9])/g, (_m, c: string) => c.toUpperCase());
}

/** "work-orders" -> "WorkOrders" */
export function pascal(kebab: string): string {
  const c = camel(kebab);
  return c.charAt(0).toUpperCase() + c.slice(1);
}

/**
 * Parses "title:text, amount:money:guarded, dueDate:date?, paid:boolean".
 * `?` after the type makes a field optional; `:guarded` gives it its own permission.
 * Throws an Error with a readable message.
 */
export function parseFields(input: string): FieldSpec[] {
  const items = input
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.length === 0) throw new Error('Give at least one field, e.g. --fields "title:text".');
  const fields: FieldSpec[] = [];
  for (const item of items) {
    const [name = "", rawType = "", ...modifiers] = item.split(":").map((s) => s.trim());
    if (!FIELD.test(name)) throw new Error(`Field "${name}": use a camelCase name such as dueDate.`);
    if (RESERVED_FIELDS.has(name)) throw new Error(`Field "${name}" is reserved (every resource has it, or --status/--assignee adds it).`);
    if (fields.some((f) => f.name === name)) throw new Error(`Field "${name}" is listed twice.`);
    const optional = rawType.endsWith("?");
    const type = rawType.replace(/\?$/, "") as FieldType;
    if (!FIELD_TYPES.includes(type)) throw new Error(`Field "${name}": unknown type "${rawType}". Use one of ${FIELD_TYPES.join(", ")}.`);
    for (const m of modifiers) if (m !== "guarded") throw new Error(`Field "${name}": unknown modifier "${m}". The only one is "guarded".`);
    const guarded = modifiers.includes("guarded");
    fields.push({ name, type, guarded, optional: type === "boolean" ? false : optional || guarded });
  }
  if (!fields.some((f) => !f.guarded)) throw new Error("At least one field must not be guarded (it names the record in lists).");
  if (fields.length > 30) throw new Error("Use at most 30 fields.");
  return fields;
}

export function parseStatuses(input: string): string[] {
  const values = input
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (values.length < 2) throw new Error('Give at least two statuses, e.g. --status "draft,sent,paid".');
  for (const v of values) if (!STATUS.test(v)) throw new Error(`Status "${v}": use lower-case letters, digits and underscores.`);
  if (new Set(values).size !== values.length) throw new Error("A status is listed twice.");
  return values;
}

/** The field that names a record (its link in lists, its page title): the first unguarded field. */
export function titleField(spec: ResourceSpec): FieldSpec {
  return spec.fields.find((f) => !f.guarded)!;
}

/** The field spec back as text, for wardstack.json and messages. */
export function formatFields(fields: FieldSpec[]): string {
  return fields.map((f) => `${f.name}:${f.type}${f.optional && !f.guarded ? "?" : ""}${f.guarded ? ":guarded" : ""}`).join(", ");
}
