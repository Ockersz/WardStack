import { z } from "zod";
import { diffChanges } from "@/wardstack/audit";
import type { AuthModel, DataStore, TenantScope } from "@/wardstack/contracts";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/wardstack/errors";
import {
  allPermissionSlugs,
  assertCan,
  defaultRoles,
  isPermissionSlug,
  superRoleNames,
  type Actor,
  type PermissionSlug,
  type RoleDefinition,
} from "@/wardstack/permissions";
import { auditBy, type AuditRecorder } from "@/wardstack/services/audit";
import {
  canSeeJob,
  isRoleTuple,
  isTeamTuple,
  jobAccess,
  ORGANIZATION_ID,
  organizationRoles,
  teamsOf,
  type JobAccess,
  type RelationTuple,
} from "./evaluator";
import type { RebacStore, TeamRecord } from "./store-contract";

const roleDefinitions = defaultRoles as Record<string, RoleDefinition>;
/** Role names are the organization relations. What each may do is `permissions.config.ts` (the schema, in code). */
export const ROLE_NAMES: readonly string[] = Object.keys(roleDefinitions);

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

/** Everything the user can see, loaded with at most three tuple queries. */
async function loadJobAccess(store: RebacStore, scope: TenantScope, userId: string): Promise<JobAccess> {
  const own = await store.listTuples(scope, { subjectType: "user", subjectIds: [userId] });
  const { leads, memberOf } = teamsOf(userId, own);
  const [ledTeams, teamShares] = await Promise.all([
    leads.length ? store.listTuples(scope, { objectType: "team", objectIds: leads }) : Promise.resolve([]),
    memberOf.length
      ? store.listTuples(scope, { objectType: "job", relation: "shared_with", subjectType: "team", subjectIds: memberOf })
      : Promise.resolve([]),
  ]);
  return jobAccess(userId, { own, ledTeams, teamShares });
}

/**
 * Relationship-based access control. Roles are relations on the organization
 * (`organization:self#MANAGER@user:<id>`), and give the permissions listed for
 * them in permissions.config.ts. Which jobs a person sees comes from
 * relationships: assignee, team lead of the assignee, or shared with them.
 */
export function createRebacModel(store: RebacStore): AuthModel {
  const isLocked = (role: string) => superRoleNames.includes(role);

  async function rolesOf(scope: TenantScope, userId: string): Promise<string[]> {
    const own = await store.listTuples(scope, { objectType: "organization", subjectType: "user", subjectIds: [userId] });
    return organizationRoles(userId, own, ROLE_NAMES);
  }

  return {
    id: "rebac",

    async getCapabilities(scope, userId) {
      const roles = await rolesOf(scope, userId);
      if (roles.some(isLocked)) return [...allPermissionSlugs];
      const slugs = new Set<PermissionSlug>();
      for (const role of roles) {
        const granted = roleDefinitions[role]?.permissions;
        if (Array.isArray(granted)) for (const slug of granted) if (isPermissionSlug(slug)) slugs.add(slug);
      }
      return [...slugs];
    },

    /** Permissions live in code, so there is nothing to upsert. Removes role tuples for roles no longer in the config. */
    async sync(scopes) {
      for (const scope of scopes) {
        const tuples = await store.listTuples(scope, { objectType: "organization" });
        const stale = tuples.filter((t) => isRoleTuple(t) && !ROLE_NAMES.includes(t.relation));
        if (stale.length) await store.writeTuples(scope, { remove: stale });
      }
      return { permissionsUpserted: allPermissionSlugs.length, permissionsRemoved: [], rolesCreated: [] };
    },

    /** A new organization needs no rows: its roles and their permissions come from the config. */
    async initializeScope() {},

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

    async canView(scope, actor, ref) {
      if (actor.capabilities.has("jobs:view_all") || ref.assigneeId === actor.userId) return true;
      return canSeeJob(await loadJobAccess(store, scope, actor.userId), ref);
    },

    async visibilityFilter(scope, actor) {
      if (actor.capabilities.has("jobs:view_all")) return { all: true };
      const access = await loadJobAccess(store, scope, actor.userId);
      return { assigneeIds: access.assigneeIds, ids: access.jobIds };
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
