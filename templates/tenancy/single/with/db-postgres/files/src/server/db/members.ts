import { asc, eq } from "drizzle-orm";
import type { DataStore } from "@/wardstack/contracts";
import { assertScope } from "@/tenancy/scope";
import { getDb } from "./client";
import { isUuid } from "./ids";
import { users } from "./schema/identity";
import { publicUserColumns } from "./user-columns";

/** SINGLE organization: every user is a member, and "active" is the user's own flag. */
export const members: DataStore["members"] = {
  async list(scope) {
    assertScope(scope);
    return getDb().select(publicUserColumns).from(users).orderBy(asc(users.name));
  },
  async get(scope, userId) {
    assertScope(scope);
    if (!isUuid(userId)) return null;
    const [row] = await getDb().select(publicUserColumns).from(users).where(eq(users.id, userId)).limit(1);
    return row ?? null;
  },
  async add(scope) {
    assertScope(scope);
  },
  async setActive(scope, userId, active) {
    assertScope(scope);
    if (!isUuid(userId)) return;
    await getDb().update(users).set({ isActive: active }).where(eq(users.id, userId));
  },
};
