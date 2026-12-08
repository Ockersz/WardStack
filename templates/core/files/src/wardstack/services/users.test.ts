import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../errors";
import { verifyPassword } from "../password";
import { createTestWorld } from "../testing/memory-store";
import { createUsersService } from "./users";

async function setup() {
  const w = createTestWorld();
  const users = createUsersService(w.store, w.authz, w.tenancy);
  return {
    ...w,
    users,
    admin: await w.actor(await w.user("admin@t.dev", { "org-a": "ADMIN" })),
    manager: await w.actor(await w.user("manager@t.dev", { "org-a": "MANAGER" })),
    staff: await w.actor(await w.user("staff@t.dev", { "org-a": "STAFF" })),
  };
}

const newUser = { email: "New.Person@T.dev", name: "New Person", password: "secret123", roles: ["STAFF"] };

describe("users service", () => {
  let t: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    t = await setup();
  });

  describe("permissions", () => {
    it("requires users:view to list and get", async () => {
      await expect(t.users.list(t.staff)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.users.get(t.staff, t.admin.userId)).rejects.toBeInstanceOf(ForbiddenError);
      expect(await t.users.list(t.manager)).toHaveLength(3);
      expect((await t.users.get(t.manager, t.staff.userId)).roles).toEqual(["STAFF"]);
    });

    it("requires users:manage to create and update", async () => {
      await expect(t.users.create(t.manager, newUser)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.users.update(t.manager, t.staff.userId, { name: "x" })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.users.create(t.staff, newUser)).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("returns 404 for unknown users", async () => {
      await expect(t.users.get(t.admin, "missing")).rejects.toBeInstanceOf(NotFoundError);
      await expect(t.users.update(t.admin, "missing", { name: "x" })).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe("create", () => {
    it("creates a member with a normalized email, hashed password and roles", async () => {
      const created = await t.users.create(t.admin, newUser);
      expect(created.email).toBe("new.person@t.dev");
      expect(created.roles).toEqual(["STAFF"]);
      const stored = await t.store.users.findByEmail("new.person@t.dev");
      expect(stored?.passwordHash).not.toBe("secret123");
      expect(await verifyPassword("secret123", stored!.passwordHash)).toBe(true);
      expect(await t.store.members.get(t.admin.scope, created.id)).not.toBeNull();
    });

    it("rejects duplicate emails with 409", async () => {
      await t.users.create(t.admin, newUser);
      const err = await t.users.create(t.admin, { ...newUser, email: "new.person@t.dev" }).catch((e) => e);
      expect(err).toBeInstanceOf(ConflictError);
      expect(err.status).toBe(409);
    });

    it("rejects unknown roles with 400", async () => {
      const err = await t.users.create(t.admin, { ...newUser, roles: ["WIZARD"] }).catch((e) => e);
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.status).toBe(400);
      expect(err.fieldErrors.roles).toMatch(/WIZARD/);
    });

    it("rejects invalid input and unknown fields with 400", async () => {
      await expect(t.users.create(t.admin, { ...newUser, email: "nope" })).rejects.toBeInstanceOf(ValidationError);
      await expect(t.users.create(t.admin, { ...newUser, password: "short" })).rejects.toBeInstanceOf(ValidationError);
      await expect(t.users.create(t.admin, { ...newUser, isAdmin: true })).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe("update and lock-out protection", () => {
    it("lets an admin change another member's roles and status", async () => {
      const updated = await t.users.update(t.admin, t.staff.userId, { roles: ["MANAGER"], isActive: false });
      expect(updated.roles).toEqual(["MANAGER"]);
      expect(updated.isActive).toBe(false);
    });

    it("lets an admin reset the password of someone only in their organization", async () => {
      const updated = await t.users.update(t.admin, t.staff.userId, { password: "reset-pass-1" });
      expect(updated.identityEditable).toBe(true);
      const stored = await t.store.users.findByEmail("staff@t.dev");
      expect(await verifyPassword("reset-pass-1", stored!.passwordHash)).toBe(true);
    });

    it("rejects unknown roles on update with 400", async () => {
      await expect(t.users.update(t.admin, t.staff.userId, { roles: ["WIZARD"] })).rejects.toBeInstanceOf(ValidationError);
    });

    it("blocks self-deactivation with 403", async () => {
      const err = await t.users.update(t.admin, t.admin.userId, { isActive: false }).catch((e) => e);
      expect(err).toBeInstanceOf(ForbiddenError);
      expect(err.status).toBe(403);
      expect((await t.store.members.get(t.admin.scope, t.admin.userId))?.isActive).toBe(true);
    });

    it("blocks changing your own roles with 403, even to the same roles", async () => {
      await expect(t.users.update(t.admin, t.admin.userId, { roles: ["STAFF"] })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(t.users.update(t.admin, t.admin.userId, { roles: ["ADMIN"] })).rejects.toBeInstanceOf(ForbiddenError);
      expect(await t.authz.getUserRoles(t.admin.scope, t.admin.userId)).toEqual(["ADMIN"]);
    });

    it("allows updating your own name and password", async () => {
      const updated = await t.users.update(t.admin, t.admin.userId, { name: "Renamed", password: "new-password-1", isActive: true });
      expect(updated.name).toBe("Renamed");
      expect(updated.roles).toEqual(["ADMIN"]);
      const stored = await t.store.users.findByEmail("admin@t.dev");
      expect(await verifyPassword("new-password-1", stored!.passwordHash)).toBe(true);
    });
  });
});
