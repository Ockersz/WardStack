import { and, asc, eq } from "drizzle-orm";
import type { DataStore, UserRecord } from "@/wardstack/contracts";
import { getDb } from "./client";
import { isUuid } from "./ids";
import { users } from "./schema/identity";
import { organizationMembers } from "./schema/tenancy";
import { tenantValues, tenantWhere } from "./tenant";
import { publicUserColumns } from "./user-columns";

/** MULTI-TENANT: members of one organization. "Active" means active globally AND in this organization. */
const memberColumns = { ...publicUserColumns, memberActive: organizationMembers.isActive };

function toRecord({ memberActive, ...u }: UserRecord & { memberActive: boolean }): UserRecord {
  return { ...u, isActive: u.isActive && memberActive };
}

export const members: DataStore["members"] = {
  async list(scope) {
    const rows = await getDb()
      .select(memberColumns)
      .from(organizationMembers)
      .innerJoin(users, eq(users.id, organizationMembers.userId))
      .where(tenantWhere(organizationMembers, scope))
      .orderBy(asc(users.name));
    return rows.map(toRecord);
  },
  async get(scope, userId) {
    const where = tenantWhere(organizationMembers, scope);
    if (!isUuid(userId)) return null;
    const [row] = await getDb()
      .select(memberColumns)
      .from(organizationMembers)
      .innerJoin(users, eq(users.id, organizationMembers.userId))
      .where(and(where, eq(organizationMembers.userId, userId)))
      .limit(1);
    return row ? toRecord(row) : null;
  },
  async add(scope, userId) {
    const values = tenantValues(scope);
    await getDb()
      .insert(organizationMembers)
      .values({ ...values, userId })
      .onConflictDoNothing();
  },
  async setActive(scope, userId, active) {
    const where = tenantWhere(organizationMembers, scope);
    if (!isUuid(userId)) return;
    await getDb()
      .update(organizationMembers)
      .set({ isActive: active })
      .where(and(where, eq(organizationMembers.userId, userId)));
  },
};
