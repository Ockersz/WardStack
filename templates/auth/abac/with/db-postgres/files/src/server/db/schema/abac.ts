import { boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { PolicyCondition, PolicyEffect } from "../../authz/evaluator";
import { tenantColumns, tenantIndexes, tenantKey } from "../tenant";
import { users } from "./identity";

/**
 * ABAC policies. Per organization in multi-tenant projects (tenantColumns), with
 * names unique per organization. See src/server/authz/evaluator.ts for semantics.
 */
export const abacPolicies = pgTable(
  "abac_policies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ...tenantColumns(),
    name: text("name").notNull(),
    description: text("description"),
    effect: text("effect").$type<PolicyEffect>().notNull(),
    actions: jsonb("actions").$type<"*" | string[]>().notNull(),
    conditions: jsonb("conditions").$type<PolicyCondition[]>().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    locked: boolean("locked").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("abac_policies_name_unique").on(t.name, ...tenantKey(t)), ...tenantIndexes("abac_policies", t)],
);

/**
 * A user's attributes. Per organization in multi-tenant projects: the key is
 * (user_id, organization_id), so one person can be "finance" in one branch only.
 */
export const abacSubjects = pgTable(
  "abac_subjects",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ...tenantColumns(),
    roles: jsonb("roles").$type<string[]>().notNull(),
    department: text("department").notNull().default(""),
    clearanceLevel: integer("clearance_level").notNull().default(1),
    attributes: jsonb("attributes").$type<Record<string, string | number | boolean>>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, ...tenantKey(t)] }), index("abac_subjects_user_idx").on(t.userId)],
);
