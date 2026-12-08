import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { tenantColumns, tenantIndexes } from "../tenant";
import { users } from "./identity";

/**
 * Append-only audit log. The store only ever INSERTs and SELECTs here: there is
 * no update or delete in the DataStore contract. `changes` holds allow-listed
 * fields only (see src/wardstack/audit.ts), never passwords or hashes.
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** organization_id in multi-tenant projects; nothing in single-tenant ones. */
    ...tenantColumns(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "set null" }),
    actorEmail: text("actor_email").notNull(),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id"),
    changes: jsonb("changes").$type<Record<string, unknown> | null>(),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_logs_created_at_idx").on(t.createdAt),
    index("audit_logs_action_idx").on(t.action),
    ...tenantIndexes("audit_logs", t),
  ],
);
