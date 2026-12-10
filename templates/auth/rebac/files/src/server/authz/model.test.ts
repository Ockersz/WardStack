import { beforeEach, describe, expect, it } from "vitest";
import { organizationIdOf, scopeFor, scopeKey, TENANCY, type TenantScope } from "@/tenancy/scope";
import { ConflictError, ForbiddenError, NotFoundError, TenantScopeError, ValidationError } from "@/wardstack/errors";
import { allPermissionSlugs, defaultRoles, superRoleNames, type Actor, type RoleDefinition } from "@/wardstack/permissions";
import { createJobsService } from "@/wardstack/services/jobs";
import { createMemoryStore } from "@/wardstack/testing/memory-store";
import { canSeeRecord, recordAccess, type RelationTuple } from "./evaluator";
import { createRebacModel, createRoleMatrixService, createTeamService, DEMO_TEAM, ROLE_NAMES } from "./model";
import type { RebacStore, TeamRecord, TupleFilter } from "./store-contract";

/** In-memory RebacStore with the same semantics as the SQL implementations (scoped, fail closed, unique names). */
function createMemoryRebacStore() {
  const tuples: (RelationTuple & { _scope: string })[] = [];
  const teams: (TeamRecord & { _scope: string })[] = [];
  let seq = 0;
  const uuid = () => `00000000-0000-4000-9000-${String(++seq).padStart(12, "0")}`;
  const same = (a: RelationTuple, b: RelationTuple) =>
    a.objectType === b.objectType && a.objectId === b.objectId && a.relation === b.relation &&
    a.subjectType === b.subjectType && a.subjectId === b.subjectId && a.subjectRelation === b.subjectRelation;
  const strip = <T extends { _scope: string }>({ _scope, ...rest }: T) => structuredClone(rest);
  const matches = (t: RelationTuple, f: TupleFilter) =>
    (f.objectType === undefined || t.objectType === f.objectType) &&
    (f.objectIds === undefined || f.objectIds.includes(t.objectId)) &&
    (f.relation === undefined || t.relation === f.relation) &&
    (f.subjectType === undefined || t.subjectType === f.subjectType) &&
    (f.subjectIds === undefined || f.subjectIds.includes(t.subjectId));

  const store: RebacStore = {
    async listTuples(scope, filter) {
      const key = scopeKey(scope);
      return tuples.filter((t) => t._scope === key && matches(t, filter)).map(strip);
    },
    async writeTuples(scope, { add = [], remove = [] }) {
      const key = scopeKey(scope);
      for (const r of remove) {
        const i = tuples.findIndex((t) => t._scope === key && same(t, r));
        if (i >= 0) tuples.splice(i, 1);
      }
      for (const a of add) if (!tuples.some((t) => t._scope === key && same(t, a))) tuples.push({ ...a, _scope: key });
    },
    async listTeams(scope) {
      const key = scopeKey(scope);
      return teams.filter((t) => t._scope === key).sort((a, b) => a.name.localeCompare(b.name)).map(strip);
    },
    async findTeam(scope, id) {
      const key = scopeKey(scope);
      const t = teams.find((x) => x._scope === key && x.id === id);
      return t ? strip(t) : null;
    },
    async findTeamByName(scope, name) {
      const key = scopeKey(scope);
      const t = teams.find((x) => x._scope === key && x.name === name);
      return t ? strip(t) : null;
    },
    async createTeam(scope, name) {
      const key = scopeKey(scope);
      if (teams.some((t) => t._scope === key && t.name === name)) throw new Error("unique violation");
      const row = { id: uuid(), name, createdAt: new Date(), _scope: key };
      teams.push(row);
      return strip(row);
    },
    async renameTeam(scope, id, name) {
      const key = scopeKey(scope);
      const t = teams.find((x) => x._scope === key && x.id === id);
      if (!t) return null;
      t.name = name;
      return strip(t);
    },
    async deleteTeam(scope, id) {
      const key = scopeKey(scope);
      const i = teams.findIndex((x) => x._scope === key && x.id === id);
      if (i < 0) return false;
      teams.splice(i, 1);
      for (let j = tuples.length - 1; j >= 0; j--) {
        const t = tuples[j]!;
        if (t._scope === key && ((t.objectType === "team" && t.objectId === id) || (t.subjectType === "team" && t.subjectId === id))) tuples.splice(j, 1);
      }
      return true;
    },
  };
  return { store, tuples };
}

const A = scopeFor("org-a");
const B = scopeFor("org-b");
const roleDefs = defaultRoles as Record<string, RoleDefinition>;
const superRole = superRoleNames[0]!;
/** A role with jobs:view but not jobs:view_all (STAFF in the default config). */
const viewOnlyRole = ROLE_NAMES.find((r) => {
  const p = roleDefs[r]!.permissions;
  return p !== "*" && p.includes("jobs:view") && !p.includes("jobs:view_all");
})!;
/** A role with jobs:view_all (MANAGER in the default config). */
const viewAllRole = ROLE_NAMES.find((r) => {
  const p = roleDefs[r]!.permissions;
  return p !== "*" && p.includes("jobs:view_all") && p.includes("jobs:create");
})!;

async function setup() {
  const data = createMemoryStore();
  const { store, tuples } = createMemoryRebacStore();
  const model = createRebacModel(store);
  const jobs = createJobsService(data, model);
  const teams = createTeamService(store, data, data.audit, model);
  const matrix = createRoleMatrixService(store, model, data.audit);
  // As db:seed does for a new organization: the config's default grants.
  await model.initializeScope(A);

  async function user(email: string, scope: TenantScope, role: string) {
    const u = await data.users.create({ email, name: email, passwordHash: "x" });
    await data.members.add(scope, u.id);
    await model.setUserRoles(scope, u.id, [role]);
    return u.id;
  }
  async function actor(userId: string, scope: TenantScope = A): Promise<Actor> {
    const u = (await data.users.findById(userId))!;
    return {
      userId,
      email: u.email,
      name: u.name,
      scope,
      organizationId: organizationIdOf(scope),
      roles: await model.getUserRoles(scope, userId),
      capabilities: new Set(await model.getCapabilities(scope, userId)),
      tokenVersion: 0,
    };
  }
  const ids = {
    admin: await user("admin@t.dev", A, superRole),
    manager: await user("manager@t.dev", A, viewAllRole),
    lead: await user("lead@t.dev", A, viewOnlyRole),
    member: await user("member@t.dev", A, viewOnlyRole),
    outsider: await user("outsider@t.dev", A, viewOnlyRole),
  };
  const base = { title: "Job", customerName: "Acme", address: "1 Main St" };
  const manager = await actor(ids.manager);
  const job = async (title: string, assigneeId: string | null) => jobs.create(manager, { ...base, title, assigneeId });
  return { data, store, tuples, model, jobs, teams, matrix, ids, user, actor, job, admin: await actor(ids.admin), manager };
}

describe("ReBAC model", () => {
  let t: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    t = await setup();
  });

  describe("roles are organization relations", () => {
    it("gives each role the permissions listed in permissions.config.ts", async () => {
      const expected = roleDefs[viewOnlyRole]!.permissions as readonly string[];
      expect((await t.model.getCapabilities(A, t.ids.lead)).sort()).toEqual([...expected].sort());
      expect((await t.model.getCapabilities(A, t.ids.admin)).sort()).toEqual([...allPermissionSlugs].sort());
      expect(await t.model.getUserRoles(A, t.ids.lead)).toEqual([viewOnlyRole]);
    });

    it("lists the config's roles, with super roles locked", async () => {
      const roles = await t.model.listRoles();
      expect(roles.map((r) => r.name)).toEqual(ROLE_NAMES);
      expect(roles.find((r) => r.name === superRole)?.locked).toBe(true);
    });

    it("rejects an unknown role", async () => {
      await expect(t.model.setUserRoles(A, t.ids.lead, ["NOPE"])).rejects.toThrow(/Unknown role/);
    });

    it("an unknown relation on the organization grants nothing, and sync removes it", async () => {
      await t.store.writeTuples(A, { add: [{ objectType: "organization", objectId: "self", relation: "GHOST", subjectType: "user", subjectId: t.ids.outsider, subjectRelation: "" }] });
      await t.model.setUserRoles(A, t.ids.outsider, []);
      expect(await t.model.getCapabilities(A, t.ids.outsider)).toEqual([]);
      await t.model.sync([A]);
      expect(t.tuples.some((x) => x.relation === "GHOST")).toBe(false);
    });

    it.runIf(TENANCY === "multi")("keeps roles per organization", async () => {
      await t.data.members.add(B, t.ids.lead);
      await t.model.setUserRoles(B, t.ids.lead, [superRole]);
      expect(await t.model.getUserRoles(A, t.ids.lead)).toEqual([viewOnlyRole]);
      expect(await t.model.getUserRoles(B, t.ids.lead)).toEqual([superRole]);
    });
  });

  describe("role matrix", () => {
    const editable = ROLE_NAMES.filter((r) => !superRoleNames.includes(r));

    it("starts from the config's defaults, and the matrix then owns them (sync does not restore)", async () => {
      const { grants } = await t.matrix.get(t.admin);
      for (const role of editable) expect([...grants[role]!].sort()).toEqual([...(roleDefs[role]!.permissions as readonly string[])].sort());
      expect(grants[superRole]).toEqual(allPermissionSlugs);

      const reduced = grants[viewOnlyRole]!.filter((s) => s !== "jobs:view");
      await t.matrix.save(t.admin, { [viewOnlyRole]: reduced });
      expect(await t.model.getCapabilities(A, t.ids.lead)).not.toContain("jobs:view");
      const report = await t.model.sync([A]);
      expect(report.rolesCreated).toEqual([]);
      expect((await t.matrix.get(t.admin)).grants[viewOnlyRole]).toEqual(reduced);
    });

    it("refuses locked roles, unknown roles and unknown permissions, and needs roles:manage", async () => {
      await expect(t.matrix.save(t.admin, { [superRole]: [] })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.matrix.save(t.admin, { NOPE: [] })).rejects.toBeInstanceOf(ValidationError);
      await expect(t.matrix.save(t.admin, { [viewOnlyRole]: ["jobs:fly"] })).rejects.toBeInstanceOf(ValidationError);
      await expect(t.matrix.get(await t.actor(t.ids.lead))).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("audits each changed role as roles:update, with slugs only", async () => {
      const { grants } = await t.matrix.get(t.admin);
      await t.matrix.save(t.admin, { [viewOnlyRole]: [...grants[viewOnlyRole]!, "users:view"], [viewAllRole]: grants[viewAllRole]! });
      const entries = await t.data.audit.list(A, { action: "roles:update" });
      expect(entries.map((e) => e.resourceId)).toEqual([viewOnlyRole]);
      expect(JSON.stringify(entries[0]!.changes)).toContain("users:view");
    });

    it("sync removes grants of permissions that left the config", async () => {
      await t.store.writeTuples(A, { add: [{ objectType: "permission", objectId: "ghost:fly", relation: "granted", subjectType: "role", subjectId: viewOnlyRole, subjectRelation: "member" }] });
      const report = await t.model.sync([A]);
      expect(report.permissionsRemoved).toEqual(["ghost:fly"]);
      expect(t.tuples.some((x) => x.objectId === "ghost:fly")).toBe(false);
    });

    it.runIf(TENANCY === "multi")("keeps grants per organization", async () => {
      await t.model.initializeScope(B);
      await t.matrix.save(t.admin, { [viewOnlyRole]: [] });
      await t.data.members.add(B, t.ids.lead);
      await t.model.setUserRoles(B, t.ids.lead, [viewOnlyRole]);
      expect(await t.model.getCapabilities(A, t.ids.lead)).toEqual([]);
      expect((await t.model.getCapabilities(B, t.ids.lead)).length).toBeGreaterThan(0);
    });
  });

  describe("record visibility", () => {
    async function crew() {
      const team = await t.teams.create(t.admin, { name: "Crew" });
      await t.teams.setPeople(t.admin, team.id, { leads: [t.ids.lead], members: [t.ids.member] });
      return team;
    }

    it("without a team, people see only their own jobs; view_all sees everything", async () => {
      const mine = await t.job("Lead's", t.ids.lead);
      await t.job("Member's", t.ids.member);
      const lead = await t.actor(t.ids.lead);
      expect((await t.jobs.list(lead)).map((j) => j.id)).toEqual([mine.id]);
      expect(await t.jobs.list(t.manager)).toHaveLength(2);
    });

    it("a team lead sees the jobs of the team's members; members do not see the lead's", async () => {
      await crew();
      const leadsJob = await t.job("Lead's", t.ids.lead);
      const membersJob = await t.job("Member's", t.ids.member);
      const outsidersJob = await t.job("Outsider's", t.ids.outsider);
      const lead = await t.actor(t.ids.lead);
      const member = await t.actor(t.ids.member);
      expect((await t.jobs.list(lead)).map((j) => j.title).sort()).toEqual(["Lead's", "Member's"]);
      expect((await t.jobs.get(lead, membersJob.id)).id).toBe(membersJob.id);
      await expect(t.jobs.get(lead, outsidersJob.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(t.jobs.get(member, leadsJob.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("a job shared with a team is visible to its leads and members, and unsharing hides it again", async () => {
      const team = await crew();
      const shared = await t.job("Outsider's", t.ids.outsider);
      await t.teams.shareJob(t.admin, team.id, shared.id);
      const member = await t.actor(t.ids.member);
      const lead = await t.actor(t.ids.lead);
      expect((await t.jobs.get(member, shared.id)).id).toBe(shared.id);
      expect((await t.jobs.list(lead)).map((j) => j.id)).toContain(shared.id);
      await t.teams.unshareJob(t.admin, team.id, shared.id);
      await expect(t.jobs.get(member, shared.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("visibility never grants an action: the permission is still needed", async () => {
      await crew();
      const membersJob = await t.job("Member's", t.ids.member);
      const lead = await t.actor(t.ids.lead);
      await expect(t.jobs.update(lead, membersJob.id, { title: "Changed" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.jobs.approve(lead, membersJob.id)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("removing the lead takes access away on the next check", async () => {
      const team = await crew();
      const membersJob = await t.job("Member's", t.ids.member);
      await t.teams.setPeople(t.admin, team.id, { leads: [], members: [t.ids.member] });
      await expect(t.jobs.get(await t.actor(t.ids.lead), membersJob.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("deleting a team removes everything it granted", async () => {
      const team = await crew();
      const shared = await t.job("Outsider's", t.ids.outsider);
      await t.teams.shareJob(t.admin, team.id, shared.id);
      await t.teams.remove(t.admin, team.id);
      expect(t.tuples.filter((x) => x.objectId === team.id || x.subjectId === team.id)).toEqual([]);
      await expect(t.jobs.get(await t.actor(t.ids.member), shared.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("visibilityFilter: all with view_all, otherwise assignees and shared ids", async () => {
      await crew();
      expect(await t.model.visibilityFilter(A, t.manager, "job")).toEqual({ all: true });
      expect(await t.model.visibilityFilter(A, await t.actor(t.ids.lead), "job")).toEqual({
        assigneeIds: [t.ids.lead, t.ids.member].sort(),
        ids: [],
      });
    });
  });

  describe("evaluator fails closed", () => {
    const user = (id: string) => ({ subjectType: "user", subjectId: id, subjectRelation: "" });

    it("ignores malformed tuples", () => {
      const access = recordAccess("u1", "job", {
        own: [
          { objectType: "team", objectId: "t1", relation: "lead", ...user("u1") },
          // a team leading a team, an unknown relation, a share with a user set: none count
          { objectType: "team", objectId: "t2", relation: "owner", ...user("u1") },
          { objectType: "job", objectId: "j9", relation: "shared_with", subjectType: "user", subjectId: "u1", subjectRelation: "member" },
        ],
        ledTeams: [
          { objectType: "team", objectId: "t1", relation: "member", subjectType: "team", subjectId: "t3", subjectRelation: "" },
          { objectType: "team", objectId: "t1", relation: "member", ...user("u2") },
          // membership of a team the user does not lead
          { objectType: "team", objectId: "t2", relation: "member", ...user("u3") },
        ],
        teamShares: [
          { objectType: "job", objectId: "j1", relation: "shared_with", subjectType: "team", subjectId: "t1", subjectRelation: "member" },
          { objectType: "job", objectId: "j2", relation: "shared_with", subjectType: "team", subjectId: "t9", subjectRelation: "member" },
        ],
      });
      expect(access).toEqual({ assigneeIds: ["u1", "u2"], recordIds: ["j1"] });
      expect(canSeeRecord(access, { id: "jX", assigneeId: null })).toBe(false);
      expect(canSeeRecord(access, { id: "j1", assigneeId: null })).toBe(true);
    });

    it("counts only shares of the record type asked about", () => {
      const share = (objectType: string, objectId: string) => ({
        objectType, objectId, relation: "shared_with", subjectType: "team", subjectId: "t1", subjectRelation: "member",
      });
      const input = {
        own: [{ objectType: "team", objectId: "t1", relation: "member", ...user("u1") }],
        ledTeams: [],
        teamShares: [share("job", "j1"), share("invoice", "i1")],
      };
      expect(recordAccess("u1", "invoice", input).recordIds).toEqual(["i1"]);
      expect(recordAccess("u1", "job", input).recordIds).toEqual(["j1"]);
      expect(recordAccess("u1", "", input).recordIds).toEqual([]);
    });
  });

  describe("team service", () => {
    it("needs roles:manage", async () => {
      const lead = await t.actor(t.ids.lead);
      await expect(t.teams.list(lead)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.teams.create(lead, { name: "Mine" })).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("validates names and rejects duplicates and unknown fields", async () => {
      await t.teams.create(t.admin, { name: "Crew" });
      await expect(t.teams.create(t.admin, { name: "Crew" })).rejects.toBeInstanceOf(ConflictError);
      await expect(t.teams.create(t.admin, { name: "  " })).rejects.toBeInstanceOf(ValidationError);
      await expect(t.teams.create(t.admin, { name: "X", extra: 1 })).rejects.toBeInstanceOf(ValidationError);
    });

    it("adds only active members of the organization", async () => {
      const team = await t.teams.create(t.admin, { name: "Crew" });
      const stranger = await t.data.users.create({ email: "x@t.dev", name: "X", passwordHash: "x" });
      await expect(t.teams.setPeople(t.admin, team.id, { leads: [], members: [stranger.id] })).rejects.toBeInstanceOf(ValidationError);
      await t.data.members.setActive(A, t.ids.member, false);
      await expect(t.teams.setPeople(t.admin, team.id, { leads: [], members: [t.ids.member] })).rejects.toBeInstanceOf(ValidationError);
    });

    it("a person listed as lead and member becomes a lead", async () => {
      const team = await t.teams.create(t.admin, { name: "Crew" });
      const after = await t.teams.setPeople(t.admin, team.id, { leads: [t.ids.lead], members: [t.ids.lead, t.ids.member] });
      expect(after.leads).toEqual([t.ids.lead]);
      expect(after.members).toEqual([t.ids.member]);
    });

    it("nobody can change their own place in a team, or delete a team they belong to", async () => {
      const team = await t.teams.create(t.admin, { name: "Crew" });
      await expect(t.teams.setPeople(t.admin, team.id, { leads: [t.ids.admin], members: [] })).rejects.toBeInstanceOf(ForbiddenError);
      // Another admin puts this admin in the team; then this admin cannot leave or delete it.
      const other = await t.actor(await t.user("admin2@t.dev", A, superRole));
      await t.teams.setPeople(other, team.id, { leads: [], members: [t.ids.admin] });
      await expect(t.teams.setPeople(t.admin, team.id, { leads: [], members: [] })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.teams.remove(t.admin, team.id)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("sharing needs a job of this organization", async () => {
      const team = await t.teams.create(t.admin, { name: "Crew" });
      await expect(t.teams.shareJob(t.admin, team.id, "00000000-0000-4000-8000-000000000999")).rejects.toBeInstanceOf(NotFoundError);
    });

    it("audits every change as team:update, with ids only", async () => {
      const team = await t.teams.create(t.admin, { name: "Crew" });
      await t.teams.setPeople(t.admin, team.id, { leads: [t.ids.lead], members: [] });
      await t.teams.rename(t.admin, team.id, { name: "Crew 2" });
      const entries = await t.data.audit.list(A, { action: "team:update" });
      expect(entries).toHaveLength(3);
      expect(entries.every((e) => e.resourceType === "team" && e.resourceId === team.id)).toBe(true);
      expect(entries.map((e) => Object.keys(e.changes ?? {}).sort())).toContainEqual(["leads", "team"]);
    });

    it("an unknown or malformed team id is a 404", async () => {
      await expect(t.teams.get(t.admin, "nope")).rejects.toBeInstanceOf(NotFoundError);
    });

    it.runIf(TENANCY === "multi")("a team of another organization is a 404", async () => {
      const team = await t.teams.create(t.admin, { name: "Crew" });
      await t.data.members.add(B, t.ids.admin);
      await t.model.setUserRoles(B, t.ids.admin, [superRole]);
      const inB = await t.actor(t.ids.admin, B);
      await expect(t.teams.get(inB, team.id)).rejects.toBeInstanceOf(NotFoundError);
      await expect(t.teams.setPeople(inB, team.id, { leads: [], members: [] })).rejects.toBeInstanceOf(NotFoundError);
    });

    it.runIf(TENANCY === "multi")("fails closed on a missing scope", async () => {
      const broken = {} as TenantScope;
      await expect(t.store.listTuples(broken, {})).rejects.toBeInstanceOf(TenantScopeError);
      await expect(t.model.getCapabilities(broken, t.ids.lead)).rejects.toBeInstanceOf(TenantScopeError);
    });
  });

  describe("demo seed", () => {
    it("creates the demo team once, only where both field staff are members", async () => {
      const staff = await t.user("staff@demo.com", A, viewOnlyRole);
      const staff2 = await t.user("staff2@demo.com", A, viewOnlyRole);
      expect(await t.model.seedDemo!(A, { "staff@demo.com": staff })).toEqual([]);
      const members = { "staff@demo.com": staff, "staff2@demo.com": staff2 };
      expect(await t.model.seedDemo!(A, members)).toHaveLength(1);
      expect(await t.model.seedDemo!(A, members)).toEqual([]);
      const team = (await t.store.listTeams(A)).find((x) => x.name === DEMO_TEAM)!;
      const details = await t.teams.get(t.admin, team.id);
      expect(details.leads).toEqual([staff2]);
      expect(details.members).toEqual([staff]);
    });
  });
});
