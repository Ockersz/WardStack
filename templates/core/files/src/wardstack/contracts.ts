/**
 * Contracts between core and adapters.
 *
 * Core and every page depend only on these interfaces and on fixed module paths:
 *   @/tenancy/scope    -> `TenantScope` type + scope helpers                        (tenancy adapter)
 *   @/server/tenancy   -> exports `tenancy: TenancyRuntime`                         (tenancy adapter)
 *   @/server/db        -> exports `store: DataStore`, `getDbEnv()`, `closeDb()`     (DB adapter)
 *   @/server/authz     -> exports `authz: AuthModel`, `authzNavItems`               (auth adapter)
 *   @/ui               -> exports a `UiKit` (see ./ui-contract.ts)                   (UI adapter)
 *   @/server/guard     -> exports `getActor`, `requireUser`, `requirePermission`     (framework adapter)
 *
 * Every tenant-owned read or write takes a `TenantScope`. In single-tenant
 * projects the scope is empty; in multi-tenant projects it is
 * `{ organizationId }` and implementations must filter by it (fail closed).
 */
import type { TenantScope } from "../tenancy/scope";
import type { AuditAction, AuditResourceType } from "./audit";
import type { PermissionSlug } from "./permissions";
import type { RecordType } from "./record-types";

export type { TenantScope };

// ---------- Identity (global: one login per person) ----------

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  /** In member lists: active globally AND in the organization. */
  isActive: boolean;
  /**
   * Session version. Every session token carries it, and a token whose version
   * differs from the database is rejected. Bumped on logout and password change.
   */
  tokenVersion: number;
  createdAt: Date;
}

export interface UserWithSecret extends UserRecord {
  passwordHash: string;
}

export interface NewUser {
  email: string;
  name: string;
  passwordHash: string;
  isActive?: boolean;
}

export type UserPatch = Partial<Pick<UserWithSecret, "name" | "isActive" | "passwordHash">>;

// ---------- Reference module: Service Jobs (tenant-owned) ----------

export const JOB_STATUSES = ["SCHEDULED", "COMPLETED", "APPROVED"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export interface JobRecord {
  id: string;
  title: string;
  customerName: string;
  address: string;
  scheduledFor: Date | null;
  /** Price in cents. null = not priced yet. */
  priceCents: number | null;
  status: JobStatus;
  assigneeId: string | null;
  notes: string | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
  approvedAt: Date | null;
}

export interface NewJob {
  title: string;
  customerName: string;
  address: string;
  scheduledFor: Date | null;
  priceCents: number | null;
  assigneeId: string | null;
  notes: string | null;
  createdById: string;
}

export type JobPatch = Partial<Omit<NewJob, "createdById">> &
  Partial<Pick<JobRecord, "status" | "completedAt" | "approvedAt">>;

// ---------- Audit log (tenant-owned, append-only) ----------

/** One immutable audit row. `changes` only ever holds allow-listed fields (see diffChanges). */
export interface AuditEntry {
  id: string;
  /** null if the user row no longer exists. */
  actorId: string | null;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  changes: Record<string, unknown> | null;
  ipAddress: string | null;
  createdAt: Date;
}

export interface NewAuditEntry {
  actorId: string | null;
  actorEmail: string;
  action: AuditAction;
  resourceType: AuditResourceType;
  resourceId?: string | null;
  changes?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

export interface AuditFilter {
  action?: string;
  resourceType?: string;
  /** Maximum rows, newest first. */
  limit?: number;
}

// ---------- DB adapter contract ----------

export interface DataStore {
  /** Global identities. Never list them unscoped: use `members`. */
  users: {
    findByEmail(email: string): Promise<UserWithSecret | null>;
    findById(id: string): Promise<UserRecord | null>;
    create(input: NewUser): Promise<UserRecord>;
    update(id: string, patch: UserPatch): Promise<UserRecord | null>;
    /** Atomically increments token_version (revoking every existing session) and returns the new value. */
    bumpTokenVersion(id: string): Promise<number>;
  };
  /** Who belongs to the scope. Single-tenant: every user. */
  members: {
    list(scope: TenantScope): Promise<UserRecord[]>;
    /** null when the user is not a member of this scope. */
    get(scope: TenantScope, userId: string): Promise<UserRecord | null>;
    /** Idempotent. Keeps an existing membership's active flag. */
    add(scope: TenantScope, userId: string): Promise<void>;
    setActive(scope: TenantScope, userId: string, active: boolean): Promise<void>;
  };
  jobs: {
    /**
     * Newest first. Only the jobs `visibility` allows: `{ all: true }`, or the jobs
     * matching ANY given criterion (an assignee or an id). A filter with no criteria
     * returns nothing (fail closed). Malformed ids are ignored.
     */
    list(scope: TenantScope, visibility: VisibilityFilter): Promise<JobRecord[]>;
    /** null when missing OR owned by another tenant. */
    findById(scope: TenantScope, id: string): Promise<JobRecord | null>;
    create(scope: TenantScope, input: NewJob): Promise<JobRecord>;
    update(scope: TenantScope, id: string, patch: JobPatch): Promise<JobRecord | null>;
    count(scope: TenantScope): Promise<number>;
  };
  /** Append-only: there is deliberately no update or delete. */
  audit: {
    record(scope: TenantScope, entry: NewAuditEntry): Promise<void>;
    /** Newest first. */
    list(scope: TenantScope, filter?: AuditFilter): Promise<AuditEntry[]>;
  };
}

// ---------- Auth adapter contract ----------

export interface RoleSummary {
  name: string;
  description: string | null;
  /** Locked roles always hold every permission and cannot be edited. */
  locked: boolean;
}

/** The facts about a record that an auth model may use to decide visibility. Passed in, so models never read the DataStore. */
export interface ResourceRef {
  /** A type registered in src/wardstack/record-types.ts, which holds its visibility rule. */
  type: RecordType;
  id: string;
  assigneeId: string | null;
  createdById: string;
}

/** Which records of one type a list may return: all of them, or those matching ANY criterion. */
export type VisibilityFilter = { all: true } | { assigneeIds?: string[]; ids?: string[] };

/** What an auth model needs to know about the actor for record checks. */
export interface VisibilityActor {
  userId: string;
  capabilities: ReadonlySet<PermissionSlug>;
}

export interface SyncReport {
  permissionsUpserted: number;
  permissionsRemoved: string[];
  rolesCreated: string[];
}

/**
 * Every auth model (RBAC, ABAC, ReBAC) implements this, so `<Can>`,
 * `requirePermission` and the services never change when the model is swapped.
 * Role assignments and grants are per scope (per organization in multi-tenant).
 */
export interface AuthModel {
  readonly id: "rbac" | "abac" | "rebac";
  /** Flattened `resource:action` list for this user in this scope. */
  getCapabilities(scope: TenantScope, userId: string): Promise<PermissionSlug[]>;
  /** Idempotently sync permissions.config.ts into storage for every existing scope. */
  sync(scopes: TenantScope[]): Promise<SyncReport>;
  /** Apply default grants to a newly created scope (organization). */
  initializeScope(scope: TenantScope): Promise<void>;
  listRoles(): Promise<RoleSummary[]>;
  getUserRoles(scope: TenantScope, userId: string): Promise<string[]>;
  setUserRoles(scope: TenantScope, userId: string, roleNames: string[]): Promise<void>;
  /**
   * Record visibility. Called by the services AFTER the permission check: a
   * permission says what the actor may do, visibility says on which records.
   * A record the actor cannot see is a 404, never a 403.
   */
  canView(scope: TenantScope, actor: VisibilityActor, ref: ResourceRef): Promise<boolean>;
  /** The filter for list queries of one resource type (the same rule as canView). */
  visibilityFilter(scope: TenantScope, actor: VisibilityActor, type: ResourceRef["type"]): Promise<VisibilityFilter>;
  /**
   * Optional demo data this model adds to a seeded scope (development only, from
   * `db:seed` with SEED_DEMO=true). Idempotent. `members` maps the demo emails
   * that belong to this scope to user ids. Returns log lines.
   */
  seedDemo?(scope: TenantScope, members: Record<string, string>): Promise<string[]>;
}

// ---------- Tenancy adapter contract ----------

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
}

/**
 * Membership and organization lookups. Single-tenant implementations are
 * trivial (one implicit scope); multi-tenant ones check the database.
 */
export interface TenancyRuntime {
  readonly mode: "single" | "multi";
  /** The scope for exactly this organization, only if the user is an ACTIVE member. */
  membershipScope(userId: string, organizationId: string): Promise<TenantScope | null>;
  /** The scope to use when none was requested (first active membership). */
  defaultScope(userId: string): Promise<TenantScope | null>;
  /** Organizations the user is an active member of, by name. Empty in single-tenant. */
  listOrganizations(userId: string): Promise<OrganizationSummary[]>;
  getOrganization(scope: TenantScope): Promise<OrganizationSummary | null>;
  /** True if the user belongs to no other organization (so this one may edit their identity). */
  isExclusiveMember(scope: TenantScope, userId: string): Promise<boolean>;
  /** Every scope, for seeding and permission sync. */
  allScopes(): Promise<TenantScope[]>;
  /** Idempotent by slug. Single-tenant returns the implicit scope with created=false. */
  ensureOrganization(org: { name: string; slug: string }): Promise<{ scope: TenantScope; created: boolean }>;
}

export interface NavItemDefinition {
  href: string;
  label: string;
  /** Hidden unless the user holds this permission. */
  permission: PermissionSlug;
}
