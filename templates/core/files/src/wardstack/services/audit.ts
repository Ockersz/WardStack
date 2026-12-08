import { AUDIT_DEFAULT_LIMIT, AUDIT_MAX_LIMIT, isAuditAction, isAuditResourceType } from "../audit";
import type { AuditEntry, AuditFilter, DataStore, NewAuditEntry, TenantScope } from "../contracts";
import { ValidationError } from "../errors";
import { assertCan, type Actor } from "../permissions";

/** Raw filter as it arrives from a query string or form (validated here). */
export interface AuditFilterInput {
  action?: unknown;
  resourceType?: unknown;
  limit?: unknown;
}

/** Anything that can append to the audit log (for adapters such as the Role Matrix). */
export type AuditRecorder = Pick<DataStore["audit"], "record">;

/** The who-did-it part of an entry, from the acting user. */
export function auditBy(actor: Actor, entry: Omit<NewAuditEntry, "actorId" | "actorEmail">): NewAuditEntry {
  return { actorId: actor.userId, actorEmail: actor.email, ...entry };
}

const blank = (v: unknown) => v === undefined || v === null || v === "";

function parseLimit(raw: unknown): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < 1) return AUDIT_DEFAULT_LIMIT;
  return Math.min(n, AUDIT_MAX_LIMIT);
}

/** Validates a raw filter against the allow-lists. Unknown values are rejected (400), blanks ignored. */
export function parseAuditFilter(raw: AuditFilterInput = {}): AuditFilter {
  const filter: AuditFilter = { limit: parseLimit(raw.limit) };
  if (!blank(raw.action)) {
    if (!isAuditAction(raw.action)) throw new ValidationError({ action: "Unknown action" });
    filter.action = raw.action;
  }
  if (!blank(raw.resourceType)) {
    if (!isAuditResourceType(raw.resourceType)) throw new ValidationError({ resourceType: "Unknown resource type" });
    filter.resourceType = raw.resourceType;
  }
  return filter;
}

/**
 * Read side of the append-only audit log. Entries are written by the other
 * services (single source of truth); there is no way to change or delete them.
 */
export function createAuditService(store: DataStore) {
  return {
    /** Needs audit:view. Only ever reads the actor's own scope (organization). */
    async list(actor: Actor, raw: AuditFilterInput = {}): Promise<AuditEntry[]> {
      assertCan(actor, "audit:view");
      return store.audit.list(actor.scope, parseAuditFilter(raw));
    },

    record(scope: TenantScope, entry: NewAuditEntry): Promise<void> {
      return store.audit.record(scope, entry);
    },
  };
}

export type AuditService = ReturnType<typeof createAuditService>;
