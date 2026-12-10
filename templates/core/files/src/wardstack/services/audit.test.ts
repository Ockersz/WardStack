import { beforeEach, describe, expect, it } from "vitest";
import { AUDIT_MAX_LIMIT, diffChanges, summarizeChanges } from "../audit";
import { ForbiddenError, UnauthorizedError, ValidationError } from "../errors";
import { hashPassword } from "../password";
import { createTestWorld } from "../testing/memory-store";
import { createAuditService } from "./audit";
import { createJobsService } from "./jobs";
import { createUsersService } from "./users";

const PASSWORD = "admin-pass-1";

async function setup() {
  const w = createTestWorld();
  const ids = {
    admin: await w.user("admin@t.dev", { "org-a": "ADMIN" }),
    manager: await w.user("manager@t.dev", { "org-a": "MANAGER" }),
    staff: await w.user("staff@t.dev", { "org-a": "STAFF" }),
  };
  await w.store.users.update(ids.admin, { passwordHash: await hashPassword(PASSWORD) });
  return {
    ...w,
    ids,
    audit: createAuditService(w.store),
    jobs: createJobsService(w.store, w.authz),
    users: createUsersService(w.store, w.authz, w.tenancy),
    admin: await w.actor(ids.admin),
    manager: await w.actor(ids.manager),
    staff: await w.actor(ids.staff),
  };
}

describe("audit service", () => {
  let t: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    t = await setup();
  });

  it("requires audit:view (ADMIN by default, not MANAGER or STAFF)", async () => {
    await expect(t.audit.list(t.manager)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(t.audit.list(t.staff)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(t.audit.list(t.admin)).resolves.toEqual([]);
  });

  it("the store is append-only: no update or delete", () => {
    expect(Object.keys(t.store.audit).sort()).toEqual(["list", "record"]);
  });

  it("records successful logins and logouts, never failed logins", async () => {
    await expect(t.auth.login("admin@t.dev", "wrong-password", "203.0.113.9")).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(t.auth.login("nobody@t.dev", "whatever", "203.0.113.9")).rejects.toBeInstanceOf(UnauthorizedError);
    expect(await t.audit.list(t.admin)).toEqual([]);

    const actor = await t.auth.login("admin@t.dev", PASSWORD, "203.0.113.9");
    await t.auth.logout(actor, "203.0.113.9");
    const [logout, login] = await t.audit.list(t.admin);
    expect(login).toMatchObject({ action: "auth:login", resourceType: "session", actorId: t.ids.admin, actorEmail: "admin@t.dev", ipAddress: "203.0.113.9" });
    expect(logout).toMatchObject({ action: "auth:logout", resourceType: "session", actorId: t.ids.admin });
  });

  it("records the job lifecycle with an allow-listed before/after diff", async () => {
    const job = await t.jobs.create(t.manager, { title: "Clean", customerName: "Acme", address: "1 Main St", priceCents: 5000, assigneeId: t.ids.staff });
    await t.jobs.update(t.manager, job.id, { priceCents: 7500, notes: "Gate code 42" });
    await t.jobs.complete(t.staff, job.id);
    await t.jobs.approve(t.manager, job.id);

    const entries = await t.audit.list(t.admin, { resourceType: "job" });
    expect(entries.map((e) => e.action)).toEqual(["job:approve", "job:complete", "job:update", "job:create"]);
    expect(entries.every((e) => e.resourceId === job.id)).toBe(true);
    const [approve, complete, update, create] = entries;
    expect(create!.changes).toMatchObject({ title: { before: null, after: "Clean" }, priceCents: { before: null, after: 5000 } });
    expect(update!.changes).toEqual({
      priceCents: { before: 5000, after: 7500 },
      notes: { before: null, after: "Gate code 42" },
    });
    expect(complete!.changes).toEqual({ status: { before: "SCHEDULED", after: "COMPLETED" } });
    expect(complete!.actorId).toBe(t.ids.staff);
    expect(approve!.changes).toEqual({ status: { before: "COMPLETED", after: "APPROVED" } });
  });

  it("records nothing for a rejected change", async () => {
    await expect(t.jobs.create(t.staff, { title: "X", customerName: "Y", address: "Z" })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await t.audit.list(t.admin)).toEqual([]);
  });

  it("records user:create and user:update without ever storing a password or hash", async () => {
    const created = await t.users.create(t.admin, { email: "new@t.dev", name: "New", password: "first-secret-1", roles: ["STAFF"] });
    await t.users.update(t.admin, created.id, { name: "Renamed", roles: ["MANAGER"], password: "second-secret-2" });

    const [update, create] = await t.audit.list(t.admin, { resourceType: "user" });
    expect(create).toMatchObject({ action: "user:create", resourceId: created.id });
    expect(create!.changes).toEqual({
      email: { before: null, after: "new@t.dev" },
      name: { before: null, after: "New" },
      roles: { before: null, after: ["STAFF"] },
    });
    expect(update!.changes).toEqual({
      name: { before: "New", after: "Renamed" },
      roles: { before: ["STAFF"], after: ["MANAGER"] },
      passwordChanged: true,
    });

    // Strict redaction: neither plaintext nor hash appears anywhere in the log.
    const hash = (await t.store.users.findByEmail("new@t.dev"))!.passwordHash;
    const everything = JSON.stringify(await t.audit.list(t.admin));
    for (const secret of ["first-secret-1", "second-secret-2", hash, "passwordHash"]) {
      expect(everything).not.toContain(secret);
    }
  });

  it("does not record an update that changed nothing", async () => {
    await t.users.update(t.admin, t.ids.staff, { name: "staff@t.dev", isActive: true });
    expect(await t.audit.list(t.admin, { action: "user:update" })).toEqual([]);
  });

  it("filters by action and resource type, ignores blanks and rejects unknown values", async () => {
    await t.auth.login("admin@t.dev", PASSWORD);
    await t.jobs.create(t.manager, { title: "A", customerName: "B", address: "C" });

    expect((await t.audit.list(t.admin, { action: "job:create" })).map((e) => e.action)).toEqual(["job:create"]);
    expect((await t.audit.list(t.admin, { resourceType: "session" })).map((e) => e.action)).toEqual(["auth:login"]);
    expect(await t.audit.list(t.admin, { action: "job:create", resourceType: "session" })).toEqual([]);
    expect(await t.audit.list(t.admin, { action: "", resourceType: "" })).toHaveLength(2);

    await expect(t.audit.list(t.admin, { action: "Not an action" })).rejects.toBeInstanceOf(ValidationError);
    await expect(t.audit.list(t.admin, { resourceType: "Not a type" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("returns 100 rows by default and never more than the maximum", async () => {
    for (let i = 0; i < AUDIT_MAX_LIMIT + 5; i++) {
      await t.audit.record(t.admin.scope, { actorId: t.ids.admin, actorEmail: "admin@t.dev", action: "auth:login", resourceType: "session" });
    }
    expect(await t.audit.list(t.admin)).toHaveLength(100);
    expect(await t.audit.list(t.admin, { limit: "10" })).toHaveLength(10);
    expect(await t.audit.list(t.admin, { limit: 10_000 })).toHaveLength(AUDIT_MAX_LIMIT);
    expect(await t.audit.list(t.admin, { limit: "abc" })).toHaveLength(100);
  });
});

describe("diffChanges / summarizeChanges", () => {
  it("only reads allow-listed keys, converts Dates and returns null when unchanged", () => {
    const at = new Date("2026-01-02T03:04:05.000Z");
    const before = { name: "A", passwordHash: "hash-1", when: null as Date | null };
    const after = { name: "B", passwordHash: "hash-2", when: at };
    expect(diffChanges(before, after, ["name", "when"])).toEqual({
      name: { before: "A", after: "B" },
      when: { before: null, after: "2026-01-02T03:04:05.000Z" },
    });
    expect(diffChanges(before, { ...before }, ["name", "when"])).toBeNull();
  });

  it("summarizes scalar and list changes in one line", () => {
    expect(
      summarizeChanges({
        name: { before: "A", after: "B" },
        roles: { before: ["STAFF"], after: ["MANAGER"] },
        passwordChanged: true,
      }),
    ).toBe("name: A → B; roles: +MANAGER -STAFF; passwordChanged: true");
    expect(summarizeChanges(null)).toBe("");
  });
});
