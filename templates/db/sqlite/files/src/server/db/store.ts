import { and, count, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import type { DataStore } from "@/wardstack/contracts";
import { getDb } from "./client";
import { isUuid } from "./ids";
import { members } from "./members";
import { auditLogs } from "./schema/audit";
import { users } from "./schema/identity";
import { jobs } from "./schema/jobs";
import { tenantValues, tenantWhere } from "./tenant";
import { publicUserColumns } from "./user-columns";

/**
 * SQLite (libSQL) implementation of the DataStore contract (see src/wardstack/contracts.ts).
 * Tenant-owned queries always go through tenantWhere/tenantValues (./tenant.ts,
 * from the tenancy adapter), which fail closed on a missing scope.
 * Membership queries live in ./members.ts (also from the tenancy adapter).
 */
export const store: DataStore = {
  users: {
    async findByEmail(email) {
      const [row] = await getDb().select().from(users).where(eq(users.email, email)).limit(1);
      return row ?? null;
    },
    async findById(id) {
      if (!isUuid(id)) return null;
      const [row] = await getDb().select(publicUserColumns).from(users).where(eq(users.id, id)).limit(1);
      return row ?? null;
    },
    async create(input) {
      const [row] = await getDb()
        .insert(users)
        .values({ email: input.email, name: input.name, passwordHash: input.passwordHash, isActive: input.isActive ?? true })
        .returning(publicUserColumns);
      return row!;
    },
    async update(id, patch) {
      if (!isUuid(id)) return null;
      const [row] = await getDb().update(users).set(defined(patch)).where(eq(users.id, id)).returning(publicUserColumns);
      return row ?? null;
    },
    async bumpTokenVersion(id) {
      if (!isUuid(id)) throw new Error("Invalid user id");
      // One atomic UPDATE ... RETURNING: concurrent bumps never lose an increment.
      const [row] = await getDb()
        .update(users)
        .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
        .where(eq(users.id, id))
        .returning({ tokenVersion: users.tokenVersion });
      if (!row) throw new Error("Unknown user");
      return row.tokenVersion;
    },
  },
  members,
  jobs: {
    async list(scope, visibility) {
      const scoped = tenantWhere(jobs, scope);
      if ("all" in visibility) return getDb().select().from(jobs).where(scoped).orderBy(...newestFirst(jobs.createdAt));
      // ANY of the criteria; malformed ids are dropped; no criteria = nothing (fail closed).
      const criteria = [];
      const assigneeIds = (visibility.assigneeIds ?? []).filter(isUuid);
      if (assigneeIds.length > 0) criteria.push(inArray(jobs.assigneeId, assigneeIds));
      const ids = (visibility.ids ?? []).filter(isUuid);
      if (ids.length > 0) criteria.push(inArray(jobs.id, ids));
      if (criteria.length === 0) return [];
      return getDb()
        .select()
        .from(jobs)
        .where(and(scoped, or(...criteria)))
        .orderBy(...newestFirst(jobs.createdAt));
    },
    async findById(scope, id) {
      const scoped = tenantWhere(jobs, scope);
      if (!isUuid(id)) return null;
      const [row] = await getDb().select().from(jobs).where(and(scoped, eq(jobs.id, id))).limit(1);
      return row ?? null;
    },
    async create(scope, input) {
      const [row] = await getDb()
        .insert(jobs)
        .values({ ...input, ...tenantValues(scope) })
        .returning();
      return row!;
    },
    async update(scope, id, patch) {
      const scoped = tenantWhere(jobs, scope);
      if (!isUuid(id)) return null;
      const [row] = await getDb()
        .update(jobs)
        .set({ ...defined(patch), updatedAt: new Date() })
        .where(and(scoped, eq(jobs.id, id)))
        .returning();
      return row ?? null;
    },
    async count(scope) {
      const [row] = await getDb().select({ n: count() }).from(jobs).where(tenantWhere(jobs, scope));
      return row?.n ?? 0;
    },
  },
  audit: {
    async record(scope, entry) {
      await getDb()
        .insert(auditLogs)
        .values({
          actorId: entry.actorId && isUuid(entry.actorId) ? entry.actorId : null,
          actorEmail: entry.actorEmail,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId ?? null,
          changes: entry.changes ?? null,
          ipAddress: entry.ipAddress ?? null,
          ...tenantValues(scope),
        });
    },
    async list(scope, filter = {}) {
      const conditions = [
        tenantWhere(auditLogs, scope),
        filter.action ? eq(auditLogs.action, filter.action) : undefined,
        filter.resourceType ? eq(auditLogs.resourceType, filter.resourceType) : undefined,
      ];
      const rows = await getDb()
        .select()
        .from(auditLogs)
        .where(and(...conditions))
        .orderBy(...newestFirst(auditLogs.createdAt))
        .limit(filter.limit ?? 100);
      // Drop organization_id (multi-tenant): it is the scope, not part of the entry.
      return rows.map((r) => ({
        id: r.id,
        actorId: r.actorId,
        actorEmail: r.actorEmail,
        action: r.action,
        resourceType: r.resourceType,
        resourceId: r.resourceId,
        changes: r.changes ?? null,
        ipAddress: r.ipAddress,
        createdAt: r.createdAt,
      }));
    },
  },
};

/**
 * Newest first. Rows written in the same millisecond keep insertion order via
 * SQLite's rowid (Postgres timestamps have microseconds, so it needs no tiebreak).
 */
function newestFirst(createdAt: AnySQLiteColumn) {
  return [desc(createdAt), desc(sql`rowid`)];
}

/** Drop undefined keys so a patch only touches the fields it names. */
function defined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
