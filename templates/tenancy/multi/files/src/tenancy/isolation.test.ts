/**
 * Multi-tenant security tests: cross-tenant isolation (404, never 403),
 * per-request membership checks, organization switching, and fail-closed scopes.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { ForbiddenError, NotFoundError, TenantScopeError, ValidationError } from "../wardstack/errors";
import { verifyPassword } from "../wardstack/password";
import { createAuditService } from "../wardstack/services/audit";
import { createJobsService } from "../wardstack/services/jobs";
import { createUsersService } from "../wardstack/services/users";
import { createTestWorld } from "../wardstack/testing/memory-store";
import { assertScope, scopeFor, type TenantScope } from "./scope";

async function setup() {
  const w = createTestWorld();
  const jobs = createJobsService(w.store, w.authz);
  const users = createUsersService(w.store, w.authz, w.tenancy);
  const ids = {
    alice: await w.user("alice@a.dev", { north: "ADMIN" }),
    bob: await w.user("bob@b.dev", { south: "ADMIN" }),
    carol: await w.user("carol@ab.dev", { north: "ADMIN", south: "STAFF" }),
    dave: await w.user("dave@b.dev", { south: "STAFF" }),
  };
  const north = await w.org("north");
  const south = await w.org("south");
  const alice = await w.actor(ids.alice, "north");
  const bob = await w.actor(ids.bob, "south");
  const jobN = await jobs.create(alice, { title: "North job", customerName: "N", address: "1 N St", assigneeId: ids.carol });
  const jobS = await jobs.create(bob, { title: "South job", customerName: "S", address: "1 S St", assigneeId: ids.carol });
  const jobS2 = await jobs.create(bob, { title: "South job 2", customerName: "S", address: "2 S St", assigneeId: ids.dave });
  return { ...w, jobs, users, ids, north, south, alice, bob, jobN, jobS, jobS2 };
}

const status = (e: unknown) => (e as { status?: number }).status;

describe("multi-tenant isolation", () => {
  let t: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    t = await setup();
  });

  describe("jobs of another organization are invisible (404, never 403)", () => {
    it("list only returns the actor's organization", async () => {
      expect((await t.jobs.list(t.alice)).map((j) => j.title)).toEqual(["North job"]);
      expect((await t.jobs.list(t.bob)).map((j) => j.title).sort()).toEqual(["South job", "South job 2"]);
    });

    it("get, update, complete and approve all return 404", async () => {
      const id = t.jobS.id;
      for (const attempt of [
        () => t.jobs.get(t.alice, id),
        () => t.jobs.update(t.alice, id, { title: "hijack" }),
        () => t.jobs.complete(t.alice, id),
        () => t.jobs.approve(t.alice, id),
      ]) {
        const err = await attempt().catch((e) => e);
        expect(err).toBeInstanceOf(NotFoundError);
        expect(status(err)).toBe(404);
      }
      expect((await t.jobs.get(t.bob, id)).title).toBe("South job");
    });

    it("cannot assign a job to someone outside the organization", async () => {
      await expect(t.jobs.create(t.alice, { title: "x", customerName: "x", address: "x", assigneeId: t.ids.dave })).rejects.toBeInstanceOf(ValidationError);
      expect((await t.jobs.assignableUsers(t.alice)).map((u) => u.id).sort()).toEqual([t.ids.alice, t.ids.carol].sort());
    });
  });

  describe("users of another organization are invisible (404)", () => {
    it("list only returns members", async () => {
      expect((await t.users.list(t.alice)).map((u) => u.email).sort()).toEqual(["alice@a.dev", "carol@ab.dev"]);
    });

    it("get and update return 404", async () => {
      for (const attempt of [() => t.users.get(t.alice, t.ids.dave), () => t.users.update(t.alice, t.ids.dave, { isActive: false })]) {
        const err = await attempt().catch((e) => e);
        expect(err).toBeInstanceOf(NotFoundError);
        expect(status(err)).toBe(404);
      }
      expect((await t.store.members.get(t.south, t.ids.dave))?.isActive).toBe(true);
    });

    it("roles and deactivation apply only to the active organization", async () => {
      await t.users.update(t.bob, t.ids.carol, { roles: ["MANAGER"], isActive: false });
      expect(await t.authz.getUserRoles(t.south, t.ids.carol)).toEqual(["MANAGER"]);
      expect(await t.authz.getUserRoles(t.north, t.ids.carol)).toEqual(["ADMIN"]);
      expect((await t.store.members.get(t.north, t.ids.carol))?.isActive).toBe(true);
    });

    it("an admin cannot rename or reset the password of someone who belongs to another organization", async () => {
      const detail = await t.users.get(t.bob, t.ids.carol);
      expect(detail.identityEditable).toBe(false);
      const err = await t.users.update(t.bob, t.ids.carol, { password: "takeover-1" }).catch((e) => e);
      expect(err).toBeInstanceOf(ForbiddenError);
      const stored = await t.store.users.findByEmail("carol@ab.dev");
      expect(await verifyPassword("takeover-1", stored!.passwordHash)).toBe(false);
    });

    it("adding an existing person from another organization keeps their identity", async () => {
      const added = await t.users.create(t.alice, { email: "dave@b.dev", name: "Renamed!", password: "attacker-pw", roles: ["STAFF"] });
      expect(added.name).toBe("dave@b.dev");
      expect(await t.store.members.get(t.north, t.ids.dave)).not.toBeNull();
      await expect(t.users.update(t.alice, t.ids.dave, { password: "takeover-2" })).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("lock-out protection applies in the active organization", async () => {
      const carolSouthAsAdmin = await (async () => {
        await t.authz.setUserRoles(t.south, t.ids.carol, ["ADMIN"]);
        return t.actor(t.ids.carol, "south");
      })();
      await expect(t.users.update(carolSouthAsAdmin, t.ids.carol, { isActive: false })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.users.update(carolSouthAsAdmin, t.ids.carol, { roles: ["STAFF"] })).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("organization switching", () => {
    it("changes capabilities and visible jobs immediately (ADMIN in North -> STAFF in South)", async () => {
      const inNorth = await t.actor(t.ids.carol, "north");
      expect(inNorth.capabilities.has("roles:manage")).toBe(true);
      expect((await t.jobs.list(inNorth)).map((j) => j.title)).toEqual(["North job"]);

      const inSouth = await t.auth.switchOrganization(inNorth, t.south.organizationId);
      expect(inSouth.organizationId).toBe(t.south.organizationId);
      expect([...inSouth.capabilities].sort()).toEqual(["jobs:complete", "jobs:view"]);
      expect(inSouth.roles).toEqual(["STAFF"]);
      expect((await t.jobs.list(inSouth)).map((j) => j.title)).toEqual(["South job"]);
      await expect(t.jobs.get(inSouth, t.jobN.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("rejects switching to an organization the user does not belong to (403)", async () => {
      for (const target of [t.south.organizationId, "org-does-not-exist"]) {
        const err = await t.auth.switchOrganization(t.alice, target).catch((e) => e);
        expect(err).toBeInstanceOf(ForbiddenError);
        expect(status(err)).toBe(403);
      }
      await expect(t.auth.switchOrganization(t.alice, "")).rejects.toBeInstanceOf(ValidationError);
    });

    it("rejects switching to an organization where the membership is deactivated", async () => {
      await t.store.members.setActive(t.south, t.ids.carol, false);
      const carol = await t.actor(t.ids.carol, "north");
      await expect(t.auth.switchOrganization(carol, t.south.organizationId)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  describe("per-request membership verification", () => {
    it("a session claiming a foreign organization falls back to the user's own", async () => {
      const actor = await t.auth.buildActor(t.ids.alice, t.south.organizationId);
      expect(actor?.organizationId).toBe(t.north.organizationId);
    });

    it("a revoked membership falls back to another organization, then to logged out", async () => {
      await t.store.members.setActive(t.south, t.ids.carol, false);
      expect((await t.auth.buildActor(t.ids.carol, t.south.organizationId))?.organizationId).toBe(t.north.organizationId);
      await t.store.members.setActive(t.north, t.ids.carol, false);
      expect(await t.auth.buildActor(t.ids.carol, t.north.organizationId)).toBeNull();
    });

    it("login fails cleanly for a user with no active organization", async () => {
      const { hashPassword } = await import("../wardstack/password");
      await t.store.users.update(t.ids.dave, { passwordHash: await hashPassword("dave-pass-1") });
      await t.store.members.setActive(t.south, t.ids.dave, false);
      await expect(t.auth.login("dave@b.dev", "dave-pass-1")).rejects.toMatchObject({ status: 401 });
    });
  });

  describe("audit log is per organization", () => {
    it("entries of one organization are never visible from another", async () => {
      const audit = createAuditService(t.store);
      // setup() created 1 North job (alice) and 2 South jobs (bob).
      const north = await audit.list(t.alice);
      const south = await audit.list(t.bob);
      expect(north.map((e) => e.resourceId)).toEqual([t.jobN.id]);
      expect(south.map((e) => e.resourceId).sort()).toEqual([t.jobS.id, t.jobS2.id].sort());
      expect(south.some((e) => e.actorId === t.ids.alice)).toBe(false);

      // Carol is ADMIN in North: her North audit view never includes South entries,
      // even when filtered to the exact action. As STAFF in South she cannot read it.
      const carolNorth = await t.actor(t.ids.carol, "north");
      expect((await audit.list(carolNorth, { action: "job:create" })).map((e) => e.resourceId)).toEqual([t.jobN.id]);
      const carolSouth = await t.auth.switchOrganization(carolNorth, t.south.organizationId);
      await expect(audit.list(carolSouth)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("an organization switch is recorded in the organization entered", async () => {
      const audit = createAuditService(t.store);
      const carolNorth = await t.actor(t.ids.carol, "north");
      await t.auth.switchOrganization(carolNorth, t.south.organizationId, "198.51.100.7");
      const bob = t.bob;
      const [entry] = await audit.list(bob, { action: "auth:org_switch" });
      expect(entry).toMatchObject({
        actorId: t.ids.carol,
        ipAddress: "198.51.100.7",
        changes: { fromOrganizationId: t.north.organizationId, toOrganizationId: t.south.organizationId },
      });
      expect(await audit.list(t.alice, { action: "auth:org_switch" })).toEqual([]);
    });

    it("the audit store refuses unscoped reads and writes", async () => {
      const bad = [{} as TenantScope, { organizationId: "" } as TenantScope];
      for (const s of bad) {
        await expect(t.store.audit.list(s)).rejects.toBeInstanceOf(TenantScopeError);
        await expect(
          t.store.audit.record(s, { actorId: null, actorEmail: "x@x.dev", action: "auth:login", resourceType: "session" }),
        ).rejects.toBeInstanceOf(TenantScopeError);
      }
    });
  });

  describe("fail closed", () => {
    const bad = [{} as TenantScope, undefined as unknown as TenantScope, { organizationId: "" } as TenantScope];

    it("scope helpers reject missing organization ids", () => {
      expect(() => scopeFor("")).toThrow(TenantScopeError);
      for (const s of bad) expect(() => assertScope(s)).toThrow(TenantScopeError);
    });

    it("stores refuse to run unscoped queries", async () => {
      for (const s of bad) {
        await expect(t.store.jobs.list(s, { all: true })).rejects.toBeInstanceOf(TenantScopeError);
        await expect(t.store.jobs.findById(s, t.jobS.id)).rejects.toBeInstanceOf(TenantScopeError);
        await expect(t.store.members.list(s)).rejects.toBeInstanceOf(TenantScopeError);
        await expect(t.authz.getCapabilities(s, t.ids.alice)).rejects.toBeInstanceOf(TenantScopeError);
      }
    });

    it("services refuse an actor without a valid scope", async () => {
      const broken = { ...t.alice, scope: {} as TenantScope };
      await expect(t.jobs.list(broken)).rejects.toBeInstanceOf(TenantScopeError);
      await expect(t.users.list(broken)).rejects.toBeInstanceOf(TenantScopeError);
    });
  });
});
