import { organizationIdOf, scopeFor, scopeKey, TENANCY, type TenantScope } from "../../tenancy/scope";
import type { AuditEntry, AuthModel, DataStore, JobRecord, OrganizationSummary, TenancyRuntime, UserRecord, UserWithSecret } from "../contracts";
import { allPermissionSlugs, defaultRoles, isPermissionSlug, superRoleNames, type Actor, type PermissionSlug, type RoleDefinition } from "../permissions";
import { createAuthService } from "../services/auth";
import { assigneeVisibility } from "../visibility";

/**
 * In-memory DataStore, AuthModel and TenancyRuntime for unit tests. They are
 * also the smallest reference implementations of the adapter contracts.
 * Everything is keyed by `scopeKey(scope)`, which throws on a missing scope,
 * so these fail closed exactly like the real stores.
 */
export function createMemoryStore() {
  const users: UserWithSecret[] = [];
  const jobs: (JobRecord & { _scope: string })[] = [];
  /** Append-only. */
  const auditLog: (AuditEntry & { _scope: string })[] = [];
  /** scopeKey -> userId -> active */
  const memberships = new Map<string, Map<string, boolean>>();
  let seq = 0;
  const id = () => `id-${++seq}`;
  const publicUser = ({ passwordHash: _p, ...u }: UserWithSecret): UserRecord => ({ ...u });
  const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
  const strip = ({ _scope, ...job }: JobRecord & { _scope: string }): JobRecord => job;

  const store: DataStore = {
    users: {
      async findByEmail(email) {
        return users.find((u) => u.email === email) ?? null;
      },
      async findById(userId) {
        const u = users.find((x) => x.id === userId);
        return u ? publicUser(u) : null;
      },
      async create(input) {
        const u: UserWithSecret = { id: id(), isActive: true, tokenVersion: 0, createdAt: new Date(), ...input };
        users.push(u);
        return publicUser(u);
      },
      async update(userId, patch) {
        const u = users.find((x) => x.id === userId);
        if (!u) return null;
        Object.assign(u, clean(patch));
        return publicUser(u);
      },
      async bumpTokenVersion(userId) {
        const u = users.find((x) => x.id === userId);
        if (!u) throw new Error(`Unknown user ${userId}`);
        u.tokenVersion += 1;
        return u.tokenVersion;
      },
    },
    members: {
      async list(scope) {
        const m = memberships.get(scopeKey(scope)) ?? new Map();
        return users.filter((u) => m.has(u.id)).map((u) => ({ ...publicUser(u), isActive: u.isActive && m.get(u.id)! }));
      },
      async get(scope, userId) {
        const m = memberships.get(scopeKey(scope));
        const u = users.find((x) => x.id === userId);
        return u && m?.has(userId) ? { ...publicUser(u), isActive: u.isActive && m.get(userId)! } : null;
      },
      async add(scope, userId) {
        const key = scopeKey(scope);
        if (!memberships.has(key)) memberships.set(key, new Map());
        const m = memberships.get(key)!;
        if (!m.has(userId)) m.set(userId, true);
      },
      async setActive(scope, userId, active) {
        const m = memberships.get(scopeKey(scope));
        if (m?.has(userId)) m.set(userId, active);
      },
    },
    jobs: {
      async list(scope, visibility) {
        const key = scopeKey(scope);
        // Same rule as the SQL stores: all, or ANY criterion; no criteria = nothing.
        const visible = (j: JobRecord) =>
          "all" in visibility ||
          (j.assigneeId !== null && (visibility.assigneeIds?.includes(j.assigneeId) ?? false)) ||
          (visibility.ids?.includes(j.id) ?? false);
        return jobs
          .filter((j) => j._scope === key && visible(j))
          .reverse()
          .map(strip);
      },
      async findById(scope, jobId) {
        const key = scopeKey(scope);
        const j = jobs.find((x) => x.id === jobId && x._scope === key);
        return j ? strip(j) : null;
      },
      async create(scope, input) {
        const now = new Date();
        const job = { id: id(), status: "SCHEDULED" as const, createdAt: now, updatedAt: now, completedAt: null, approvedAt: null, ...input, _scope: scopeKey(scope) };
        jobs.push(job);
        return strip(job);
      },
      async update(scope, jobId, patch) {
        const key = scopeKey(scope);
        const j = jobs.find((x) => x.id === jobId && x._scope === key);
        if (!j) return null;
        Object.assign(j, clean(patch), { updatedAt: new Date() });
        return strip(j);
      },
      async count(scope) {
        const key = scopeKey(scope);
        return jobs.filter((j) => j._scope === key).length;
      },
    },
    audit: {
      async record(scope, entry) {
        auditLog.push({
          id: id(),
          resourceId: null,
          changes: null,
          ipAddress: null,
          ...entry,
          // Stored as JSON (like jsonb): later edits to the caller's object cannot change the log.
          ...(entry.changes ? { changes: JSON.parse(JSON.stringify(entry.changes)) } : {}),
          createdAt: new Date(),
          _scope: scopeKey(scope),
        });
      },
      async list(scope, filter = {}) {
        const key = scopeKey(scope);
        return auditLog
          .filter((e) => e._scope === key && (!filter.action || e.action === filter.action) && (!filter.resourceType || e.resourceType === filter.resourceType))
          .reverse()
          .slice(0, filter.limit ?? 100)
          .map(({ _scope, ...e }) => e);
      },
    },
  };
  return Object.assign(store, { _users: users, _jobs: jobs, _memberships: memberships, _audit: auditLog });
}

export type MemoryStore = ReturnType<typeof createMemoryStore>;

/** RBAC semantics from permissions.config.ts, with role assignments per scope. */
export function createMemoryAuthz(): AuthModel {
  const roles = defaultRoles as Record<string, RoleDefinition>;
  const userRoles = new Map<string, string[]>();
  const k = (scope: TenantScope, userId: string) => `${scopeKey(scope)}|${userId}`;
  return {
    id: "rbac",
    ...assigneeVisibility,
    async getCapabilities(scope, userId) {
      const names = userRoles.get(k(scope, userId)) ?? [];
      if (names.some((n) => superRoleNames.includes(n))) return [...allPermissionSlugs];
      const set = new Set<PermissionSlug>();
      for (const n of names) {
        const perms = roles[n]?.permissions;
        if (Array.isArray(perms)) perms.filter(isPermissionSlug).forEach((p) => set.add(p));
      }
      return [...set];
    },
    async sync() {
      return { permissionsUpserted: allPermissionSlugs.length, permissionsRemoved: [], rolesCreated: Object.keys(roles) };
    },
    async initializeScope(scope) {
      scopeKey(scope);
    },
    async listRoles() {
      return Object.entries(roles).map(([name, def]) => ({ name, description: def.description, locked: def.permissions === "*" }));
    },
    async getUserRoles(scope, userId) {
      return userRoles.get(k(scope, userId)) ?? [];
    },
    async setUserRoles(scope, userId, names) {
      userRoles.set(k(scope, userId), [...names]);
    },
  };
}

/** Organizations + membership checks over a memory store. Mirrors the real runtimes for both modes. */
export function createMemoryTenancy(store: MemoryStore): TenancyRuntime {
  const orgs: OrganizationSummary[] = [];
  // Only built in single-tenant projects: in multi, scopeFor("") throws (fail closed).
  const single = () => scopeFor("");
  const activeIn = (orgId: string, userId: string) => {
    const scope = scopeFor(orgId);
    const u = store._users.find((x) => x.id === userId);
    return !!u && u.isActive && store._memberships.get(scopeKey(scope))?.get(userId) === true;
  };
  const byName = (a: OrganizationSummary, b: OrganizationSummary) => a.name.localeCompare(b.name);

  return {
    mode: TENANCY,
    async membershipScope(userId, organizationId) {
      if (TENANCY === "single") return null;
      return orgs.some((o) => o.id === organizationId) && activeIn(organizationId, userId) ? scopeFor(organizationId) : null;
    },
    async defaultScope(userId) {
      if (TENANCY === "single") return single();
      const first = [...orgs].sort(byName).find((o) => activeIn(o.id, userId));
      return first ? scopeFor(first.id) : null;
    },
    async listOrganizations(userId) {
      return TENANCY === "single" ? [] : [...orgs].sort(byName).filter((o) => activeIn(o.id, userId));
    },
    async getOrganization(scope) {
      const id = organizationIdOf(scope);
      return orgs.find((o) => o.id === id) ?? null;
    },
    async isExclusiveMember(scope, userId) {
      if (TENANCY === "single") return true;
      const mine = scopeKey(scope);
      return [...store._memberships].every(([key, m]) => key === mine || !m.has(userId));
    },
    async allScopes() {
      return TENANCY === "single" ? [single()] : orgs.map((o) => scopeFor(o.id));
    },
    async ensureOrganization(org) {
      if (TENANCY === "single") return { scope: single(), created: false };
      const existing = orgs.find((o) => o.slug === org.slug);
      if (existing) return { scope: scopeFor(existing.id), created: false };
      const created = { id: `org-${org.slug}`, name: org.name, slug: org.slug };
      orgs.push(created);
      return { scope: scopeFor(created.id), created: true };
    },
  };
}

/**
 * A ready-made test world that works in both tenancy modes.
 *   const w = createTestWorld();
 *   const id = await w.user("a@t.dev", { "org-a": "ADMIN" });
 *   const actor = await w.actor(id, "org-a");
 * In single-tenant projects every org slug maps to the one implicit scope.
 */
export function createTestWorld() {
  const store = createMemoryStore();
  const authz = createMemoryAuthz();
  const tenancy = createMemoryTenancy(store);
  const auth = createAuthService(store, authz, tenancy);

  async function org(slug = "org-a") {
    return (await tenancy.ensureOrganization({ name: slug, slug })).scope;
  }

  /** Creates a user with a role in each listed organization. Returns the user id. */
  async function user(email: string, roleBySlug: Record<string, string>) {
    const u = (await store.users.findByEmail(email)) ?? (await store.users.create({ email, name: email, passwordHash: "x" }));
    for (const [slug, role] of Object.entries(roleBySlug)) {
      const scope = await org(slug);
      await store.members.add(scope, u.id);
      await authz.setUserRoles(scope, u.id, [role]);
    }
    return u.id;
  }

  /** The user's actor in the given organization (verifies membership like a real request). */
  async function actor(userId: string, slug = "org-a"): Promise<Actor> {
    const a = await auth.buildActor(userId, organizationIdOf(await org(slug)));
    if (!a) throw new Error(`No actor for ${userId} in ${slug}`);
    return a;
  }

  return { store, authz, tenancy, auth, org, user, actor };
}
