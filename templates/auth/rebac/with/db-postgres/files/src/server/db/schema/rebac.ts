import { index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { tenantColumns, tenantIndexes, tenantKey } from "../tenant";

/** Teams. Per organization in multi-tenant projects, with names unique per organization. */
export const rebacTeams = pgTable(
  "rebac_teams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ...tenantColumns(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("rebac_teams_name_unique").on(t.name, ...tenantKey(t)), ...tenantIndexes("rebac_teams", t)],
);

/**
 * Relationship tuples: object#relation@subject (see src/server/authz/evaluator.ts).
 * Ids are text because one column holds users, teams, jobs and the organization.
 * `subject_relation` is "" for a direct subject. Per organization in multi-tenant
 * projects: organization_id is part of the key.
 */
export const rebacTuples = pgTable(
  "rebac_tuples",
  {
    ...tenantColumns(),
    objectType: text("object_type").notNull(),
    objectId: text("object_id").notNull(),
    relation: text("relation").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    subjectRelation: text("subject_relation").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.objectType, t.objectId, t.relation, t.subjectType, t.subjectId, t.subjectRelation, ...tenantKey(t)] }),
    index("rebac_tuples_subject_idx").on(t.subjectType, t.subjectId),
  ],
);
