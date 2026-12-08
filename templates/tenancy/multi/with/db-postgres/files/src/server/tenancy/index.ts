/**
 * Tenancy runtime: MULTI-TENANT (Postgres).
 * Every check reads the database, so a revoked membership or a deactivated
 * user takes effect on the very next request.
 */
import { and, asc, eq, ne, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { isUuid } from "@/server/db/ids";
import { users } from "@/server/db/schema/identity";
import { organizationMembers, organizations } from "@/server/db/schema/tenancy";
import { organizationIdOf, scopeFor } from "@/tenancy/scope";
import type { OrganizationSummary, TenancyRuntime } from "@/wardstack/contracts";

const summary = { id: organizations.id, name: organizations.name, slug: organizations.slug };

/** Organizations where the user AND their membership are active, by name. */
async function activeOrganizations(userId: string, onlyOrganizationId?: string): Promise<OrganizationSummary[]> {
  if (!isUuid(userId)) return [];
  const conditions: (SQL | undefined)[] = [
    eq(organizationMembers.userId, userId),
    eq(organizationMembers.isActive, true),
    eq(users.isActive, true),
  ];
  if (onlyOrganizationId !== undefined) conditions.push(eq(organizationMembers.organizationId, onlyOrganizationId));
  return getDb()
    .select(summary)
    .from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.organizationId))
    .innerJoin(users, eq(users.id, organizationMembers.userId))
    .where(and(...conditions))
    .orderBy(asc(organizations.name), asc(organizations.id));
}

export const tenancy: TenancyRuntime = {
  mode: "multi",

  async membershipScope(userId, organizationId) {
    if (!isUuid(organizationId)) return null;
    const [org] = await activeOrganizations(userId, organizationId);
    return org ? scopeFor(org.id) : null;
  },

  async defaultScope(userId) {
    const [org] = await activeOrganizations(userId);
    return org ? scopeFor(org.id) : null;
  },

  listOrganizations: (userId) => activeOrganizations(userId),

  async getOrganization(scope) {
    const id = organizationIdOf(scope);
    if (!id || !isUuid(id)) return null;
    const [org] = await getDb().select(summary).from(organizations).where(eq(organizations.id, id)).limit(1);
    return org ?? null;
  },

  async isExclusiveMember(scope, userId) {
    const id = organizationIdOf(scope);
    if (!id || !isUuid(userId)) return false;
    const others = await getDb()
      .select({ id: organizationMembers.organizationId })
      .from(organizationMembers)
      .where(and(eq(organizationMembers.userId, userId), ne(organizationMembers.organizationId, id)))
      .limit(1);
    return others.length === 0;
  },

  async allScopes() {
    const rows = await getDb().select({ id: organizations.id }).from(organizations).orderBy(asc(organizations.name));
    return rows.map((r) => scopeFor(r.id));
  },

  async ensureOrganization({ name, slug }) {
    const inserted = await getDb()
      .insert(organizations)
      .values({ name, slug })
      .onConflictDoNothing({ target: organizations.slug })
      .returning({ id: organizations.id });
    if (inserted[0]) return { scope: scopeFor(inserted[0].id), created: true };
    const [existing] = await getDb().select({ id: organizations.id }).from(organizations).where(eq(organizations.slug, slug)).limit(1);
    if (!existing) throw new Error(`Could not create organization ${slug}`);
    return { scope: scopeFor(existing.id), created: false };
  },
};
