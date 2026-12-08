import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tenantColumns, tenantIndexes } from "../tenant";
import { users } from "./identity";

/**
 * Append-only audit log. The store only ever INSERTs and SELECTs here: there is
 * no update or delete in the DataStore contract. `changes` holds allow-listed
 * fields only (see src/wardstack/audit.ts), never passwords or hashes.
 */
export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    /** organization_id in multi-tenant projects; nothing in single-tenant ones. */
    ...tenantColumns(),
    actorId: text("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id"),
    changes: text("changes", { mode: "json" }).$type<Record<string, unknown> | null>(),
    ipAddress: text("ip_address"),
    /** Milliseconds, so newest-first ordering holds for entries written in the same second. */
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_logs_created_at_idx").on(t.createdAt),
    index("audit_logs_action_idx").on(t.action),
    ...tenantIndexes("audit_logs", t),
  ],
);
