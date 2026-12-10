import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { tenantColumns, tenantIndexes, tenantKey } from "../tenant";

/** Teams. Per organization in multi-tenant projects, with names unique per organization. */
export const rebacTeams = sqliteTable(
  "rebac_teams",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ...tenantColumns(),
    name: text("name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("rebac_teams_name_unique").on(t.name, ...tenantKey(t)), ...tenantIndexes("rebac_teams", t)],
);

/**
 * Relationship tuples: object#relation@subject (see src/server/authz/evaluator.ts).
 * Ids are text because one column holds users, teams, jobs and the organization.
 * `subject_relation` is "" for a direct subject. Per organization in multi-tenant
 * projects: organization_id is part of the key.
 */
export const rebacTuples = sqliteTable(
  "rebac_tuples",
  {
    ...tenantColumns(),
    objectType: text("object_type").notNull(),
    objectId: text("object_id").notNull(),
    relation: text("relation").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    subjectRelation: text("subject_relation").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.objectType, t.objectId, t.relation, t.subjectType, t.subjectId, t.subjectRelation, ...tenantKey(t)] }),
    index("rebac_tuples_subject_idx").on(t.subjectType, t.subjectId),
  ],
);
