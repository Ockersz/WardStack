import { and, asc, eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { isUuid } from "@/server/db/ids";
import { abacPolicies, abacSubjects } from "@/server/db/schema/abac";
import { tenantKey, tenantValues, tenantWhere } from "@/server/db/tenant";
import { DEFAULT_SUBJECT, type AbacStore } from "./store-contract";

/**
 * SQLite (libSQL) implementation of AbacStore. Every query goes through
 * tenantWhere/tenantValues, which fail closed on a missing scope BEFORE any
 * early return; malformed ids are "not found".
 */
const policyColumns = {
  id: abacPolicies.id,
  name: abacPolicies.name,
  description: abacPolicies.description,
  effect: abacPolicies.effect,
  actions: abacPolicies.actions,
  conditions: abacPolicies.conditions,
  isActive: abacPolicies.isActive,
  locked: abacPolicies.locked,
  createdAt: abacPolicies.createdAt,
  updatedAt: abacPolicies.updatedAt,
};

/** Drop undefined keys so a patch only touches the fields it names. */
function defined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

export const abacStore: AbacStore = {
  async listPolicies(scope) {
    return getDb()
      .select(policyColumns)
      .from(abacPolicies)
      .where(tenantWhere(abacPolicies, scope))
      .orderBy(asc(abacPolicies.createdAt), asc(abacPolicies.name));
  },

  async findPolicy(scope, id) {
    const scoped = tenantWhere(abacPolicies, scope);
    if (!isUuid(id)) return null;
    const [row] = await getDb().select(policyColumns).from(abacPolicies).where(and(scoped, eq(abacPolicies.id, id))).limit(1);
    return row ?? null;
  },

  async createPolicy(scope, policy) {
    const [row] = await getDb()
      .insert(abacPolicies)
      .values({ ...policy, ...tenantValues(scope) })
      .returning(policyColumns);
    return row!;
  },

  async updatePolicy(scope, id, patch) {
    const scoped = tenantWhere(abacPolicies, scope);
    if (!isUuid(id)) return null;
    const [row] = await getDb()
      .update(abacPolicies)
      .set({ ...defined(patch), updatedAt: new Date() })
      .where(and(scoped, eq(abacPolicies.id, id)))
      .returning(policyColumns);
    return row ?? null;
  },

  async deletePolicy(scope, id) {
    const scoped = tenantWhere(abacPolicies, scope);
    if (!isUuid(id)) return false;
    const deleted = await getDb().delete(abacPolicies).where(and(scoped, eq(abacPolicies.id, id))).returning({ id: abacPolicies.id });
    return deleted.length > 0;
  },

  async getSubject(scope, userId) {
    const scoped = tenantWhere(abacSubjects, scope);
    if (!isUuid(userId)) return null;
    const [row] = await getDb()
      .select({
        roles: abacSubjects.roles,
        department: abacSubjects.department,
        clearanceLevel: abacSubjects.clearanceLevel,
        attributes: abacSubjects.attributes,
      })
      .from(abacSubjects)
      .where(and(scoped, eq(abacSubjects.userId, userId)))
      .limit(1);
    return row ?? null;
  },

  async setSubject(scope, userId, patch) {
    const values = tenantValues(scope);
    if (!isUuid(userId)) throw new Error("Invalid user id");
    const set = defined({ roles: patch.roles, department: patch.department, clearanceLevel: patch.clearanceLevel, attributes: patch.attributes });
    await getDb()
      .insert(abacSubjects)
      .values({
        userId,
        ...values,
        roles: patch.roles ?? [...DEFAULT_SUBJECT.roles],
        department: patch.department ?? DEFAULT_SUBJECT.department,
        clearanceLevel: patch.clearanceLevel ?? DEFAULT_SUBJECT.clearanceLevel,
        attributes: patch.attributes ?? { ...DEFAULT_SUBJECT.attributes },
      })
      .onConflictDoUpdate({ target: [abacSubjects.userId, ...tenantKey(abacSubjects)], set: { ...set, updatedAt: new Date() } });
  },
};
