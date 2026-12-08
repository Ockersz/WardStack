import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { PolicyCondition } from "../../authz/evaluator";
import { tenantColumns, tenantIndexes, tenantKey } from "../tenant";
import { users } from "./identity";

/**
 * ABAC policies. Per organization in multi-tenant projects (tenantColumns), with
 * names unique per organization. See src/server/authz/evaluator.ts for semantics.
 */
export const abacPolicies = sqliteTable(
  "abac_policies",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ...tenantColumns(),
    name: text("name").notNull(),
    description: text("description"),
    effect: text("effect", { enum: ["allow", "deny"] }).notNull(),
    actions: text("actions", { mode: "json" }).$type<"*" | string[]>().notNull(),
    conditions: text("conditions", { mode: "json" }).$type<PolicyCondition[]>().notNull(),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().defaultNow(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("abac_policies_name_unique").on(t.name, ...tenantKey(t)), ...tenantIndexes("abac_policies", t)],
);

/**
 * A user's attributes. Per organization in multi-tenant projects: the key is
 * (user_id, organization_id), so one person can be "finance" in one branch only.
 */
export const abacSubjects = sqliteTable(
  "abac_subjects",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ...tenantColumns(),
    roles: text("roles", { mode: "json" }).$type<string[]>().notNull(),
    department: text("department").notNull().default(""),
    clearanceLevel: integer("clearance_level").notNull().default(1),
    attributes: text("attributes", { mode: "json" }).$type<Record<string, string | number | boolean>>().notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, ...tenantKey(t)] }), index("abac_subjects_user_idx").on(t.userId)],
);
