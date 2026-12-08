import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { tenantColumns, tenantIndexes } from "../tenant";
import { users } from "./identity";

export const jobStatus = pgEnum("job_status", ["SCHEDULED", "COMPLETED", "APPROVED"]);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** organization_id in multi-tenant projects; nothing in single-tenant ones. */
    ...tenantColumns(),
    title: text("title").notNull(),
    customerName: text("customer_name").notNull(),
    address: text("address").notNull(),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    priceCents: integer("price_cents"),
    status: jobStatus("status").notNull().default("SCHEDULED"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    notes: text("notes"),
    createdById: uuid("created_by_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
  },
  (t) => [index("jobs_assignee_idx").on(t.assigneeId), ...tenantIndexes("jobs", t)],
);
