import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { createTestWorld } from "../testing/memory-store";
import type { AuthModel } from "../contracts";
import { createJobsService } from "./jobs";

async function setup() {
  const w = createTestWorld();
  const jobs = createJobsService(w.store, w.authz);
  const ids = {
    admin: await w.user("admin@t.dev", { "org-a": "ADMIN" }),
    manager: await w.user("manager@t.dev", { "org-a": "MANAGER" }),
    staff: await w.user("staff@t.dev", { "org-a": "STAFF" }),
    otherStaff: await w.user("staff2@t.dev", { "org-a": "STAFF" }),
  };
  return {
    ...w,
    jobs,
    admin: await w.actor(ids.admin),
    manager: await w.actor(ids.manager),
    staff: await w.actor(ids.staff),
    otherStaff: await w.actor(ids.otherStaff),
  };
}

describe("jobs service", () => {
  let t: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    t = await setup();
  });

  const base = { title: "Clean", customerName: "Acme", address: "1 Main St" };

  it("lets a manager create a priced job", async () => {
    const job = await t.jobs.create(t.manager, { ...base, priceCents: 5000, assigneeId: t.staff.userId });
    expect(job.priceCents).toBe(5000);
    expect(job.status).toBe("SCHEDULED");
  });

  it("forbids staff from creating jobs", async () => {
    await expect(t.jobs.create(t.staff, base)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects a price field from a user without jobs:edit_pricing", async () => {
    const job = await t.jobs.create(t.manager, { ...base, assigneeId: t.staff.userId });
    await expect(t.jobs.update(t.staff, job.id, { priceCents: 1 })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("rejects unknown fields such as status", async () => {
    const job = await t.jobs.create(t.manager, base);
    await expect(t.jobs.update(t.manager, job.id, { status: "APPROVED" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("shows staff only their assigned jobs", async () => {
    await t.jobs.create(t.manager, { ...base, assigneeId: t.staff.userId });
    const hidden = await t.jobs.create(t.manager, { ...base, assigneeId: t.otherStaff.userId });
    const visible = await t.jobs.list(t.staff);
    expect(visible).toHaveLength(1);
    await expect(t.jobs.get(t.staff, hidden.id)).rejects.toBeInstanceOf(NotFoundError);
    expect(await t.jobs.list(t.manager)).toHaveLength(2);
  });

  it("runs the complete -> approve workflow with the right permissions", async () => {
    const job = await t.jobs.create(t.manager, { ...base, assigneeId: t.staff.userId });
    await expect(t.jobs.approve(t.manager, job.id)).rejects.toBeInstanceOf(ConflictError);
    await expect(t.jobs.complete(t.manager, job.id)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await t.jobs.complete(t.staff, job.id)).status).toBe("COMPLETED");
    await expect(t.jobs.approve(t.staff, job.id)).rejects.toBeInstanceOf(ForbiddenError);
    expect((await t.jobs.approve(t.manager, job.id)).status).toBe("APPROVED");
    await expect(t.jobs.update(t.admin, job.id, { title: "Changed" })).rejects.toBeInstanceOf(ConflictError);
  });

  it("does not let staff complete someone else's job", async () => {
    const job = await t.jobs.create(t.manager, { ...base, assigneeId: t.otherStaff.userId });
    await expect(t.jobs.complete(t.staff, job.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects an assignee who is not an active member", async () => {
    await t.store.members.setActive(t.admin.scope, t.otherStaff.userId, false);
    await expect(t.jobs.create(t.manager, { ...base, assigneeId: t.otherStaff.userId })).rejects.toBeInstanceOf(ValidationError);
    await expect(t.jobs.create(t.manager, { ...base, assigneeId: "missing" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("gives ADMIN every permission", async () => {
    expect(t.admin.capabilities.has("roles:manage")).toBe(true);
    expect(t.admin.capabilities.has("jobs:edit_pricing")).toBe(true);
  });

  it("treats deactivated users as logged out", async () => {
    await t.store.users.update(t.staff.userId, { isActive: false });
    expect(await t.auth.buildActor(t.staff.userId, t.staff.organizationId)).toBeNull();
  });

  describe("visibility comes from the auth model", () => {
    /** A relationship-style rule: staff also see the jobs listed for them, besides their own. */
    function sharedWith(shared: Record<string, string[]>): Pick<AuthModel, "canView" | "visibilityFilter"> {
      return {
        async canView(_scope, actor, ref) {
          return ref.assigneeId === actor.userId || (shared[actor.userId] ?? []).includes(ref.id);
        },
        async visibilityFilter(_scope, actor) {
          return { assigneeIds: [actor.userId], ids: shared[actor.userId] ?? [] };
        },
      };
    }

    it("lists and opens a job the model shares, and still hides the rest", async () => {
      const shared = await t.jobs.create(t.manager, { ...base, title: "Shared", assigneeId: t.otherStaff.userId });
      const hidden = await t.jobs.create(t.manager, { ...base, title: "Hidden", assigneeId: t.otherStaff.userId });
      const own = await t.jobs.create(t.manager, { ...base, title: "Own", assigneeId: t.staff.userId });
      const jobs = createJobsService(t.store, sharedWith({ [t.staff.userId]: [shared.id] }));
      expect((await jobs.list(t.staff)).map((j) => j.title).sort()).toEqual(["Own", "Shared"]);
      expect((await jobs.get(t.staff, shared.id)).id).toBe(shared.id);
      expect((await jobs.get(t.staff, own.id)).id).toBe(own.id);
      await expect(jobs.get(t.staff, hidden.id)).rejects.toBeInstanceOf(NotFoundError);
    });

    it("still needs the permission: visibility never grants an action", async () => {
      const shared = await t.jobs.create(t.manager, { ...base, assigneeId: t.otherStaff.userId });
      const jobs = createJobsService(t.store, sharedWith({ [t.staff.userId]: [shared.id] }));
      await expect(jobs.update(t.staff, shared.id, { title: "Changed" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(jobs.approve(t.staff, shared.id)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("store filter: any criterion matches, none matches nothing (fail closed)", async () => {
      const a = await t.jobs.create(t.manager, { ...base, title: "A", assigneeId: t.staff.userId });
      const b = await t.jobs.create(t.manager, { ...base, title: "B", assigneeId: t.otherStaff.userId });
      await t.jobs.create(t.manager, { ...base, title: "C" });
      const titles = async (v: Parameters<typeof t.store.jobs.list>[1]) => (await t.store.jobs.list(t.staff.scope, v)).map((j) => j.title).sort();
      expect(await titles({ all: true })).toEqual(["A", "B", "C"]);
      expect(await titles({ assigneeIds: [t.staff.userId], ids: [b.id] })).toEqual(["A", "B"]);
      expect(await titles({ assigneeIds: [t.staff.userId, t.otherStaff.userId] })).toEqual(["A", "B"]);
      expect(await titles({ assigneeIds: [] })).toEqual([]);
      expect(await titles({ ids: [a.id] })).toEqual(["A"]);
      expect(await titles({})).toEqual([]);
      expect(await titles({ ids: [] })).toEqual([]);
    });
  });
});
