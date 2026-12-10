/**
 * Audit log vocabulary and redaction. Pure TypeScript: no framework, DB or UI.
 *
 * Entries are recorded by the core services (and the Role Matrix), so server
 * actions and /api routes are audited identically. `changes` is built ONLY with
 * diffChanges() and an explicit allow-list of keys: raw records are never
 * stored, so password hashes and other secrets cannot leak into the log.
 *
 * Resources added with `create-wardstack add` bring their own actions and
 * resource types (with labels) through src/resources/audit.ts.
 */
import { resourceAuditActions, resourceAuditResourceTypes } from "../resources/audit";

export const AUDIT_ACTIONS = [
  "auth:login",
  "auth:logout",
  "auth:org_switch",
  "job:create",
  "job:update",
  "job:complete",
  "job:approve",
  "user:create",
  "user:update",
  "roles:update",
  "team:update",
  ...(Object.keys(resourceAuditActions) as (keyof typeof resourceAuditActions)[]),
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_RESOURCE_TYPES = [
  "session",
  "job",
  "user",
  "role",
  "team",
  ...(Object.keys(resourceAuditResourceTypes) as (keyof typeof resourceAuditResourceTypes)[]),
] as const;
export type AuditResourceType = (typeof AUDIT_RESOURCE_TYPES)[number];

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  "auth:login": "Signed in",
  "auth:logout": "Signed out",
  "auth:org_switch": "Switched organization",
  "job:create": "Job created",
  "job:update": "Job updated",
  "job:complete": "Job completed",
  "job:approve": "Job approved",
  "user:create": "User added",
  "user:update": "User updated",
  "roles:update": "Role permissions changed",
  "team:update": "Team changed",
  ...resourceAuditActions,
};

export const AUDIT_RESOURCE_LABELS: Record<AuditResourceType, string> = {
  session: "Session",
  job: "Job",
  user: "User",
  role: "Role",
  team: "Team",
  ...resourceAuditResourceTypes,
};

/** Rows returned when no limit is given, and the most ever returned. */
export const AUDIT_DEFAULT_LIMIT = 100;
export const AUDIT_MAX_LIMIT = 200;

export const isAuditAction = (v: unknown): v is AuditAction =>
  typeof v === "string" && (AUDIT_ACTIONS as readonly string[]).includes(v);

export const isAuditResourceType = (v: unknown): v is AuditResourceType =>
  typeof v === "string" && (AUDIT_RESOURCE_TYPES as readonly string[]).includes(v);

export interface FieldChange {
  before: unknown;
  after: unknown;
}

/** JSON-safe value: Dates become ISO strings, undefined becomes null. */
function normalize(value: unknown): unknown {
  if (value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalize);
  return value;
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Allow-list diff: `{ key: { before, after } }` for each allowed key whose value
 * changed, or null when nothing changed. Keys outside `allowedKeys` are never
 * read, so a record that carries a password hash cannot leak it.
 * Pass `before = null` for a creation (every set field is reported).
 */
export function diffChanges<T extends object, K extends keyof T & string>(
  before: T | null | undefined,
  after: T | null | undefined,
  allowedKeys: readonly K[],
): Record<string, FieldChange> | null {
  const out: Record<string, FieldChange> = {};
  for (const key of allowedKeys) {
    const b = normalize(before ? before[key] : undefined);
    const a = normalize(after ? after[key] : undefined);
    if (!same(b, a)) out[key] = { before: b, after: a };
  }
  return Object.keys(out).length ? out : null;
}

const isFieldChange = (v: unknown): v is FieldChange =>
  typeof v === "object" && v !== null && !Array.isArray(v) && "before" in v && "after" in v;

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.length ? value.map(show).join(", ") : "none";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

/** One-line, human-readable summary of an entry's `changes`, for tables. */
export function summarizeChanges(changes: Record<string, unknown> | null | undefined): string {
  if (!changes) return "";
  const parts: string[] = [];
  for (const [key, value] of Object.entries(changes)) {
    if (!isFieldChange(value)) {
      parts.push(`${key}: ${show(value)}`);
    } else if (Array.isArray(value.before) || Array.isArray(value.after)) {
      const before = (Array.isArray(value.before) ? value.before : []).map(String);
      const after = (Array.isArray(value.after) ? value.after : []).map(String);
      const added = after.filter((x) => !before.includes(x)).map((x) => `+${x}`);
      const removed = before.filter((x) => !after.includes(x)).map((x) => `-${x}`);
      parts.push(`${key}: ${[...added, ...removed].join(" ") || "reordered"}`);
    } else if (value.before === null) {
      parts.push(`${key}: ${show(value.after)}`);
    } else {
      parts.push(`${key}: ${show(value.before)} → ${show(value.after)}`);
    }
  }
  return parts.join("; ");
}
