import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { tenantColumns, tenantIndexes } from "../tenant";
import { users } from "./identity";

export const JOB_STATUS_VALUES = ["SCHEDULED", "COMPLETED", "APPROVED"] as const;

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    /** organization_id in multi-tenant projects; nothing in single-tenant ones. */
    ...tenantColumns(),
    title: text("title").notNull(),
    customerName: text("customer_name").notNull(),
    address: text("address").notNull(),
    scheduledFor: integer("scheduled_for", { mode: "timestamp_ms" }),
    priceCents: integer("price_cents"),
    status: text("status", { enum: JOB_STATUS_VALUES }).notNull().default("SCHEDULED"),
    assigneeId: text("assignee_id").references(() => users.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdById: text("created_by_id")
      .notNull()
      .references(() => users.id),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().defaultNow(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().defaultNow(),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    approvedAt: integer("approved_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("jobs_assignee_idx").on(t.assigneeId), ...tenantIndexes("jobs", t)],
);
