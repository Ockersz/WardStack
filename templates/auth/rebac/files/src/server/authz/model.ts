import { z } from "zod";
import { diffChanges } from "@/wardstack/audit";
import type { AuthModel, DataStore, TenantScope } from "@/wardstack/contracts";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/wardstack/errors";
import {
  allPermissionSlugs,
  assertCan,
  defaultRoles,
  isPermissionSlug,
  permissions,
  superRoleNames,
  type Actor,
  type PermissionSlug,
  type RoleDefinition,
} from "@/wardstack/permissions";
import { recordTypeRule } from "@/wardstack/record-types";
import { auditBy, type AuditRecorder } from "@/wardstack/services/audit";
import {
  canSeeRecord,
  isGrantTuple,
  isRoleTuple,
  isTeamTuple,
  ORGANIZATION_ID,
  organizationRoles,
  recordAccess,
  roleGrants,
  teamsOf,
  type RecordAccess,
  type RelationTuple,
} from "./evaluator";
import type { RebacStore, TeamRecord } from "./store-contract";

const roleDefinitions = defaultRoles as Record<string, RoleDefinition>;
/** Role names (from permissions.config.ts) are the organization relations. */
export const ROLE_NAMES: readonly string[] = Object.keys(roleDefinitions);
const isLocked = (role: string) => superRoleNames.includes(role);
const EDITABLE_ROLES = ROLE_NAMES.filter((r) => !isLocked(r));

/** What a role may do in this scope: permission:<slug>#granted@role:<ROLE>#member. */
const grantTuple = (role: string, slug: string): RelationTuple => ({
  objectType: "permission",
  objectId: slug,
  relation: "granted",
  subjectType: "role",
  subjectId: role,
  subjectRelation: "member",
});

/** Marks a role's defaults as applied in this scope: after that, the Role Matrix owns its grants. */
const initializedTuple = (role: string): RelationTuple => ({
  objectType: "role",
  objectId: role,
  relation: "initialized",
  subjectType: "organization",
  subjectId: ORGANIZATION_ID,
  subjectRelation: "",
});

/** role -> granted, known slugs in this scope. Super roles are not stored: they always hold everything. */
async function loadGrants(store: RebacStore, scope: TenantScope, roles: readonly string[]): Promise<Record<string, PermissionSlug[]>> {
  const tuples = roles.length ? await store.listTuples(scope, { objectType: "permission", subjectType: "role", subjectIds: [...roles] }) : [];
  const grants = roleGrants(tuples, roles);
  return Object.fromEntries(Object.entries(grants).map(([r, slugs]) => [r, slugs.filter(isPermissionSlug)]));
}

/** Applies the config's defaults to every editable role not yet initialized in this scope. Returns those roles. */
async function applyDefaults(store: RebacStore, scope: TenantScope): Promise<string[]> {
  const markers = await store.listTuples(scope, { objectType: "role", relation: "initialized" });
  const done = new Set(markers.filter((t) => t.subjectType === "organization").map((t) => t.objectId));
  const pending = EDITABLE_ROLES.filter((r) => !done.has(r));
  const add: RelationTuple[] = [];
  for (const role of pending) {
    const defaults = roleDefinitions[role]!.permissions;
    if (Array.isArray(defaults)) for (const slug of defaults) add.push(grantTuple(role, slug));
    add.push(initializedTuple(role));
  }
  if (add.length) await store.writeTuples(scope, { add });
  return pending;
}

const roleTuple = (userId: string, role: string): RelationTuple => ({
  objectType: "organization",
  objectId: ORGANIZATION_ID,
  relation: role,
  subjectType: "user",
  subjectId: userId,
  subjectRelation: "",
});

const teamTuple = (teamId: string, relation: "lead" | "member", userId: string): RelationTuple => ({
  objectType: "team",
  objectId: teamId,
  relation,
  subjectType: "user",
  subjectId: userId,
  subjectRelation: "",
});

const teamShareTuple = (jobId: string, teamId: string): RelationTuple => ({
  objectType: "job",
  objectId: jobId,
  relation: "shared_with",
  subjectType: "team",
  subjectId: teamId,
  subjectRelation: "member",
});

/** Everything the user can see of one record type, loaded with at most three tuple queries. */
async function loadRecordAccess(store: RebacStore, scope: TenantScope, userId: string, objectType: string): Promise<RecordAccess> {
  const own = await store.listTuples(scope, { subjectType: "user", subjectIds: [userId] });
  const { leads, memberOf } = teamsOf(userId, own);
  const [ledTeams, teamShares] = await Promise.all([
    leads.length ? store.listTuples(scope, { objectType: "team", objectIds: leads }) : Promise.resolve([]),
    memberOf.length
      ? store.listTuples(scope, { objectType, relation: "shared_with", subjectType: "team", subjectIds: memberOf })
      : Promise.resolve([]),
  ]);
  return recordAccess(userId, objectType, { own, ledTeams, teamShares });
}

/**
 * Relationship-based access control. Roles are relations on the organization
 * (`organization:self#MANAGER@user:<id>`); what each role may do is stored per
 * scope as grant tuples (the Role Matrix), seeded once from permissions.config.ts.
 * Which jobs a person sees comes from relationships: assignee, team lead of the
 * assignee, or shared with them.
 */
export function createRebacModel(store: RebacStore): AuthModel {
  async function rolesOf(scope: TenantScope, userId: string): Promise<string[]> {
    const own = await store.listTuples(scope, { objectType: "organization", subjectType: "user", subjectIds: [userId] });
    return organizationRoles(userId, own, ROLE_NAMES);
  }

  return {
    id: "rebac",

    async getCapabilities(scope, userId) {
      const roles = await rolesOf(scope, userId);
      // Super roles always hold everything, even if no grant is stored.
      if (roles.some(isLocked)) return [...allPermissionSlugs];
      const grants = await loadGrants(store, scope, roles);
      return [...new Set(Object.values(grants).flat())];
    },

    /**
     * For every scope: applies the defaults to roles not yet initialized there
     * (afterwards the Role Matrix owns them), and removes grants of slugs and
     * roles that left the config, and role tuples of roles that left it.
     */
    async sync(scopes) {
      const removed = new Set<string>();
      const rolesCreated = new Set<string>();
      for (const scope of scopes) {
        for (const role of await applyDefaults(store, scope)) rolesCreated.add(role);
        const [organization, grants] = await Promise.all([
          store.listTuples(scope, { objectType: "organization" }),
          store.listTuples(scope, { objectType: "permission", relation: "granted" }),
        ]);
        const staleRoles = organization.filter((t) => isRoleTuple(t) && !ROLE_NAMES.includes(t.relation));
        const staleGrants = grants.filter((t) => isGrantTuple(t) && (!isPermissionSlug(t.objectId) || !EDITABLE_ROLES.includes(t.subjectId)));
        for (const t of staleGrants) if (!isPermissionSlug(t.objectId)) removed.add(t.objectId);
        if (staleRoles.length || staleGrants.length) await store.writeTuples(scope, { remove: [...staleRoles, ...staleGrants] });
      }
      return { permissionsUpserted: allPermissionSlugs.length, permissionsRemoved: [...removed].sort(), rolesCreated: [...rolesCreated].sort() };
    },

    /** A new organization gets the config's default grants for every editable role. */
    async initializeScope(scope) {
      await applyDefaults(store, scope);
    },

    async listRoles() {
      return ROLE_NAMES.map((name) => ({ name, description: roleDefinitions[name]?.description ?? null, locked: isLocked(name) }));
    },

    getUserRoles: rolesOf,

    async setUserRoles(scope, userId, roleNames) {
      const next = [...new Set(roleNames)];
      const unknown = next.filter((r) => !ROLE_NAMES.includes(r));
      if (unknown.length) throw new Error(`Unknown role: ${unknown.join(", ")}`);
      const current = await rolesOf(scope, userId);
      await store.writeTuples(scope, {
        remove: current.filter((r) => !next.includes(r)).map((r) => roleTuple(userId, r)),
        add: next.filter((r) => !current.includes(r)).map((r) => roleTuple(userId, r)),
      });
    },

    // The record type's rule (src/wardstack/record-types.ts), plus relationships:
    // the lead of a team the assignee is on, and records shared with a team.
    async canView(scope, actor, ref) {
      const rule = recordTypeRule(ref.type);
      if (!rule) return false;
      if (!rule.assignee) return true;
      if (rule.viewAll && actor.capabilities.has(rule.viewAll)) return true;
      if (ref.assigneeId !== null && ref.assigneeId === actor.userId) return true;
      return canSeeRecord(await loadRecordAccess(store, scope, actor.userId, ref.type), ref);
    },

    async visibilityFilter(scope, actor, type) {
      const rule = recordTypeRule(type);
      if (!rule) return {}; // no criteria: matches nothing
      if (!rule.assignee) return { all: true };
      if (rule.viewAll && actor.capabilities.has(rule.viewAll)) return { all: true };
      const access = await loadRecordAccess(store, scope, actor.userId, type);
      return { assigneeIds: access.assigneeIds, ids: access.recordIds };
    },

    /** Demo: in a scope with both field staff, staff2 leads "Field crew" and staff is a member. */
    async seedDemo(scope, members) {
      const lead = members["staff2@demo.com"];
      const member = members["staff@demo.com"];
      if (!lead || !member) return [];
      const existing = await store.findTeamByName(scope, DEMO_TEAM);
      if (existing) return [];
      const team = await store.createTeam(scope, DEMO_TEAM);
      await store.writeTuples(scope, { add: [teamTuple(team.id, "lead", lead), teamTuple(team.id, "member", member)] });
      return [`team ${DEMO_TEAM} (lead staff2@demo.com, member staff@demo.com)`];
    },
  };
}

export const DEMO_TEAM = "Field crew";

// ---------- Role Matrix (admin) ----------

/**
 * Role Matrix service: the same interface as RBAC's, so the same pages work.
 * Needs roles:manage. Locked (super) roles cannot be edited. Reads and writes
 * only the actor's scope. Changes are audited as roles:update.
 */
export function createRoleMatrixService(store: RebacStore, model: AuthModel, audit: AuditRecorder) {
  return {
    async get(actor: Actor) {
      assertCan(actor, "roles:manage");
      const roles = await model.listRoles();
      const grants = await loadGrants(store, actor.scope, EDITABLE_ROLES);
      return {
        roles,
        permissions: allPermissionSlugs.map((slug) => ({ slug, description: permissions[slug] })),
        grants: Object.fromEntries(roles.map((r) => [r.name, r.locked ? [...allPermissionSlugs] : (grants[r.name] ?? [])])) as Record<string, PermissionSlug[]>,
      };
    },

    /** Replaces grants, in the actor's scope, for every editable role listed in `grants`. */
    async save(actor: Actor, grants: Record<string, string[]>) {
      assertCan(actor, "roles:manage");
      for (const [roleName, slugs] of Object.entries(grants)) {
        if (!ROLE_NAMES.includes(roleName)) throw new ValidationError({ _form: `Unknown role: ${roleName}` });
        if (isLocked(roleName)) throw new ForbiddenError(undefined, `${roleName} always has every permission and cannot be edited.`);
        const bad = slugs.filter((s) => !isPermissionSlug(s));
        if (bad.length) throw new ValidationError({ _form: `Unknown permission: ${bad.join(", ")}` });
      }
      // Saving a role counts as initializing it: db:seed will not bring its defaults back.
      await applyDefaults(store, actor.scope);
      const current = await loadGrants(store, actor.scope, Object.keys(grants));
      for (const [roleName, slugs] of Object.entries(grants)) {
        const before: string[] = current[roleName] ?? [];
        const next = [...new Set(slugs)].sort();
        await store.writeTuples(actor.scope, {
          remove: before.filter((s) => !next.includes(s)).map((s) => grantTuple(roleName, s)),
          add: next.filter((s) => !before.includes(s)).map((s) => grantTuple(roleName, s)),
        });
        // One audit entry per role whose grants actually changed (slugs only: allow-listed).
        const changes = diffChanges({ permissions: [...before].sort() }, { permissions: next }, ["permissions"]);
        if (changes) {
          await audit.record(actor.scope, auditBy(actor, { action: "roles:update", resourceType: "role", resourceId: roleName, changes }));
        }
      }
    },
  };
}

// ---------- Teams (admin) ----------

/** What the audit log may record about a team: its name and ids only. */
interface TeamAuditView {
  name?: string;
  leads?: string[];
  members?: string[];
  sharedJobs?: string[];
}
const TEAM_AUDIT_FIELDS = ["name", "leads", "members", "sharedJobs"] as const;
const auditView = (d: TeamDetails): TeamAuditView => ({ name: d.name, leads: d.leads, members: d.members, sharedJobs: d.sharedJobIds });

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (result.success) return result.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length ? String(issue.path[0]) : "_form";
    fieldErrors[key] ??= issue.message;
  }
  throw new ValidationError(fieldErrors);
}

const teamNameSchema = z.object({ name: z.string().trim().min(1, "Enter a team name").max(80, "At most 80 characters") }).strict();
const teamPeopleSchema = z
  .object({
    leads: z.array(z.string().min(1)).max(500),
    members: z.array(z.string().min(1)).max(500),
  })
  .strict();

export interface TeamDetails extends TeamRecord {
  /** User ids, sorted. A lead is not repeated in `members`. */
  leads: string[];
  members: string[];
  /** Ids of the jobs shared with this team. */
  sharedJobIds: string[];
}

/**
 * Teams and job sharing in the actor's scope. Every method needs roles:manage.
 * People must be active members of the scope, and nobody can change their own
 * place in a team (that would let them widen what they can see). Only jobs the
 * actor can see can be shared (an unseen job is a 404).
 * Every change is audited as team:update.
 */
export function createTeamService(
  store: RebacStore,
  data: Pick<DataStore, "members" | "jobs">,
  audit: AuditRecorder,
  visibility: Pick<AuthModel, "canView">,
) {
  async function find(actor: Actor, id: string): Promise<TeamRecord> {
    const team = await store.findTeam(actor.scope, id);
    if (!team) throw new NotFoundError("Team not found.");
    return team;
  }

  async function details(actor: Actor, team: TeamRecord): Promise<TeamDetails> {
    const [people, shares] = await Promise.all([
      store.listTuples(actor.scope, { objectType: "team", objectIds: [team.id] }),
      store.listTuples(actor.scope, { objectType: "job", relation: "shared_with", subjectType: "team", subjectIds: [team.id] }),
    ]);
    const leads = [...new Set(people.filter((t) => isTeamTuple(t) && t.relation === "lead").map((t) => t.subjectId))].sort();
    const members = [...new Set(people.filter((t) => isTeamTuple(t) && t.relation === "member").map((t) => t.subjectId))]
      .filter((id) => !leads.includes(id))
      .sort();
    const sharedJobIds = [...new Set(shares.filter((t) => t.subjectRelation === "member").map((t) => t.objectId))].sort();
    return { ...team, leads, members, sharedJobIds };
  }

  async function record(actor: Actor, team: TeamRecord, before: TeamAuditView | null, after: TeamAuditView | null) {
    const changes = diffChanges(before, after, TEAM_AUDIT_FIELDS);
    if (!changes) return;
    await audit.record(
      actor.scope,
      auditBy(actor, { action: "team:update", resourceType: "team", resourceId: team.id, changes: { team: team.name, ...changes } }),
    );
  }

  async function assertActiveMembers(actor: Actor, ids: string[], field: string) {
    for (const id of ids) {
      const member = await data.members.get(actor.scope, id);
      if (!member || !member.isActive) throw new ValidationError({ [field]: "Choose active users of this organization" });
    }
  }

  const service = {
    async list(actor: Actor): Promise<TeamDetails[]> {
      assertCan(actor, "roles:manage");
      const teams = await store.listTeams(actor.scope);
      return Promise.all(teams.map((t) => details(actor, t)));
    },

    async get(actor: Actor, id: string): Promise<TeamDetails> {
      assertCan(actor, "roles:manage");
      return details(actor, await find(actor, id));
    },

    /** Active members of the scope, for choosing leads and members. */
    async people(actor: Actor): Promise<{ id: string; name: string; email: string }[]> {
      assertCan(actor, "roles:manage");
      const members = await data.members.list(actor.scope);
      return members.filter((u) => u.isActive).map((u) => ({ id: u.id, name: u.name, email: u.email }));
    },

    async create(actor: Actor, raw: unknown): Promise<TeamRecord> {
      assertCan(actor, "roles:manage");
      const { name } = parse(teamNameSchema, raw);
      if (await store.findTeamByName(actor.scope, name)) throw new ConflictError("A team with that name already exists.");
      const team = await store.createTeam(actor.scope, name);
      await record(actor, team, null, { name: team.name });
      return team;
    },

    async rename(actor: Actor, id: string, raw: unknown): Promise<TeamRecord> {
      assertCan(actor, "roles:manage");
      const team = await find(actor, id);
      const { name } = parse(teamNameSchema, raw);
      const clash = await store.findTeamByName(actor.scope, name);
      if (clash && clash.id !== id) throw new ConflictError("A team with that name already exists.");
      const renamed = await store.renameTeam(actor.scope, id, name);
      if (!renamed) throw new NotFoundError("Team not found.");
      await record(actor, renamed, { name: team.name }, { name: renamed.name });
      return renamed;
    },

    async remove(actor: Actor, id: string): Promise<void> {
      assertCan(actor, "roles:manage");
      const before = await details(actor, await find(actor, id));
      if (before.leads.includes(actor.userId) || before.members.includes(actor.userId)) {
        throw new ForbiddenError(undefined, "You cannot delete a team you belong to.");
      }
      if (!(await store.deleteTeam(actor.scope, id))) throw new NotFoundError("Team not found.");
      await record(actor, before, auditView(before), null);
    },

    /** Replaces the team's leads and members. A person listed in both becomes a lead. */
    async setPeople(actor: Actor, id: string, raw: unknown): Promise<TeamDetails> {
      assertCan(actor, "roles:manage");
      const before = await details(actor, await find(actor, id));
      const input = parse(teamPeopleSchema, raw);
      const leads = [...new Set(input.leads)].sort();
      const members = [...new Set(input.members)].filter((m) => !leads.includes(m)).sort();
      const wasIn = (u: string) => (before.leads.includes(u) ? "lead" : before.members.includes(u) ? "member" : null);
      const isIn = (u: string) => (leads.includes(u) ? "lead" : members.includes(u) ? "member" : null);
      if (wasIn(actor.userId) !== isIn(actor.userId)) throw new ForbiddenError(undefined, "You cannot change your own place in a team.");
      // Only people being added need checking: removing a deactivated person must stay possible.
      await assertActiveMembers(actor, leads.filter((u) => !before.leads.includes(u)), "leads");
      await assertActiveMembers(actor, members.filter((u) => !before.members.includes(u)), "members");

      const tuplesOf = (l: string[], m: string[]) => [...l.map((u) => teamTuple(id, "lead", u)), ...m.map((u) => teamTuple(id, "member", u))];
      const key = (t: RelationTuple) => `${t.relation}|${t.subjectId}`;
      const oldTuples = tuplesOf(before.leads, before.members);
      const newTuples = tuplesOf(leads, members);
      const newKeys = new Set(newTuples.map(key));
      const oldKeys = new Set(oldTuples.map(key));
      await store.writeTuples(actor.scope, {
        remove: oldTuples.filter((t) => !newKeys.has(key(t))),
        add: newTuples.filter((t) => !oldKeys.has(key(t))),
      });
      const after = { ...before, leads, members };
      await record(actor, before, { leads: before.leads, members: before.members }, { leads, members });
      return after;
    },

    /** Everyone on the team (leads included) can then see the job. */
    async shareJob(actor: Actor, id: string, jobId: string): Promise<void> {
      assertCan(actor, "roles:manage");
      const before = await details(actor, await find(actor, id));
      const job = await data.jobs.findById(actor.scope, jobId);
      const ref = job && { type: "job" as const, id: job.id, assigneeId: job.assigneeId, createdById: job.createdById };
      if (!ref || !(await visibility.canView(actor.scope, actor, ref))) throw new NotFoundError("Job not found.");
      if (before.sharedJobIds.includes(jobId)) return;
      await store.writeTuples(actor.scope, { add: [teamShareTuple(jobId, id)] });
      await record(actor, before, { sharedJobs: before.sharedJobIds }, { sharedJobs: [...before.sharedJobIds, jobId].sort() });
    },

    async unshareJob(actor: Actor, id: string, jobId: string): Promise<void> {
      assertCan(actor, "roles:manage");
      const before = await details(actor, await find(actor, id));
      if (!before.sharedJobIds.includes(jobId)) return;
      await store.writeTuples(actor.scope, { remove: [teamShareTuple(jobId, id)] });
      await record(actor, before, { sharedJobs: before.sharedJobIds }, { sharedJobs: before.sharedJobIds.filter((j) => j !== jobId) });
    },
  };
  return service;
}

export type TeamService = ReturnType<typeof createTeamService>;
