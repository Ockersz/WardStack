import { and, asc, eq, inArray, or, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { isUuid } from "@/server/db/ids";
import { rebacTeams, rebacTuples } from "@/server/db/schema/rebac";
import { tenantValues, tenantWhere } from "@/server/db/tenant";
import type { RebacStore, RelationTuple, TupleFilter } from "./store-contract";

/**
 * SQLite (libSQL) implementation of RebacStore. Writes run in BEGIN IMMEDIATE
 * transactions, so concurrent saves wait instead of failing. Every query goes through
 * tenantWhere/tenantValues, which fail closed on a missing scope BEFORE any
 * early return; malformed team ids are "not found".
 */
const tupleColumns = {
  objectType: rebacTuples.objectType,
  objectId: rebacTuples.objectId,
  relation: rebacTuples.relation,
  subjectType: rebacTuples.subjectType,
  subjectId: rebacTuples.subjectId,
  subjectRelation: rebacTuples.subjectRelation,
};
const teamColumns = { id: rebacTeams.id, name: rebacTeams.name, createdAt: rebacTeams.createdAt };

/** null = the filter matches nothing (an empty id list). */
function filterWhere(filter: TupleFilter): SQL[] | null {
  if (filter.objectIds?.length === 0 || filter.subjectIds?.length === 0) return null;
  const parts: SQL[] = [];
  if (filter.objectType !== undefined) parts.push(eq(rebacTuples.objectType, filter.objectType));
  if (filter.objectIds) parts.push(inArray(rebacTuples.objectId, filter.objectIds));
  if (filter.relation !== undefined) parts.push(eq(rebacTuples.relation, filter.relation));
  if (filter.subjectType !== undefined) parts.push(eq(rebacTuples.subjectType, filter.subjectType));
  if (filter.subjectIds) parts.push(inArray(rebacTuples.subjectId, filter.subjectIds));
  return parts;
}

const sameTuple = (t: RelationTuple) =>
  and(
    eq(rebacTuples.objectType, t.objectType),
    eq(rebacTuples.objectId, t.objectId),
    eq(rebacTuples.relation, t.relation),
    eq(rebacTuples.subjectType, t.subjectType),
    eq(rebacTuples.subjectId, t.subjectId),
    eq(rebacTuples.subjectRelation, t.subjectRelation),
  );

export const rebacStore: RebacStore = {
  async listTuples(scope, filter) {
    const scoped = tenantWhere(rebacTuples, scope);
    const parts = filterWhere(filter);
    if (!parts) return [];
    return getDb()
      .select(tupleColumns)
      .from(rebacTuples)
      .where(and(scoped, ...parts));
  },

  async writeTuples(scope, { add = [], remove = [] }) {
    const scoped = tenantWhere(rebacTuples, scope);
    const values = tenantValues(scope);
    if (!add.length && !remove.length) return;
    await getDb().transaction(async (tx) => {
      for (const t of remove) await tx.delete(rebacTuples).where(and(scoped, sameTuple(t)));
      if (add.length) {
        await tx
          .insert(rebacTuples)
          .values(add.map((t) => ({ ...t, ...values })))
          .onConflictDoNothing();
      }
    });
  },

  async listTeams(scope) {
    return getDb().select(teamColumns).from(rebacTeams).where(tenantWhere(rebacTeams, scope)).orderBy(asc(rebacTeams.name));
  },

  async findTeam(scope, id) {
    const scoped = tenantWhere(rebacTeams, scope);
    if (!isUuid(id)) return null;
    const [row] = await getDb().select(teamColumns).from(rebacTeams).where(and(scoped, eq(rebacTeams.id, id))).limit(1);
    return row ?? null;
  },

  async findTeamByName(scope, name) {
    const scoped = tenantWhere(rebacTeams, scope);
    const [row] = await getDb().select(teamColumns).from(rebacTeams).where(and(scoped, eq(rebacTeams.name, name))).limit(1);
    return row ?? null;
  },

  async createTeam(scope, name) {
    const [row] = await getDb()
      .insert(rebacTeams)
      .values({ name, ...tenantValues(scope) })
      .returning(teamColumns);
    return row!;
  },

  async renameTeam(scope, id, name) {
    const scoped = tenantWhere(rebacTeams, scope);
    if (!isUuid(id)) return null;
    const [row] = await getDb().update(rebacTeams).set({ name }).where(and(scoped, eq(rebacTeams.id, id))).returning(teamColumns);
    return row ?? null;
  },

  async deleteTeam(scope, id) {
    const teamsScoped = tenantWhere(rebacTeams, scope);
    const tuplesScoped = tenantWhere(rebacTuples, scope);
    if (!isUuid(id)) return false;
    return getDb().transaction(async (tx) => {
      const deleted = await tx.delete(rebacTeams).where(and(teamsScoped, eq(rebacTeams.id, id))).returning({ id: rebacTeams.id });
      if (!deleted.length) return false;
      await tx
        .delete(rebacTuples)
        .where(
          and(
            tuplesScoped,
            or(
              and(eq(rebacTuples.objectType, "team"), eq(rebacTuples.objectId, id)),
              and(eq(rebacTuples.subjectType, "team"), eq(rebacTuples.subjectId, id)),
            ),
          ),
        );
      return true;
    });
  },
};
