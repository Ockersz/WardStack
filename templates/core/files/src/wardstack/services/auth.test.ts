import { SignJWT } from "jose";
import { beforeEach, describe, expect, it } from "vitest";
import { TooManyRequestsError, UnauthorizedError } from "../errors";
import { hashPassword } from "../password";
import { createMemoryRateLimiter } from "../rate-limit";
import { signSession, verifySession } from "../session";
import { createTestWorld } from "../testing/memory-store";
import { createAuthService } from "./auth";
import { createUsersService } from "./users";

const STAFF_PASSWORD = "staff-pass-1";

async function setup() {
  const w = createTestWorld();
  const adminId = await w.user("admin@t.dev", { "org-a": "ADMIN" });
  const staffId = await w.user("staff@t.dev", { "org-a": "STAFF" });
  await w.store.users.update(staffId, { passwordHash: await hashPassword(STAFF_PASSWORD) });
  const users = createUsersService(w.store, w.authz, w.tenancy);
  return { ...w, adminId, staffId, users };
}

type World = Awaited<ReturnType<typeof setup>>;

/** What the framework guard does on every request: verify the cookie, then build the actor. */
async function actorFromToken(t: World, token: string) {
  const claims = await verifySession(token);
  return claims ? t.auth.buildActor(claims.userId, claims.organizationId, claims.tokenVersion) : null;
}

/** What startSession() signs for an actor. */
const tokenFor = (a: { userId: string; organizationId: string | null; tokenVersion: number }) =>
  signSession({ userId: a.userId, organizationId: a.organizationId, tokenVersion: a.tokenVersion });

describe("session revocation (tokenVersion)", () => {
  let t: World;
  beforeEach(async () => {
    t = await setup();
  });

  it("puts the token version in the token and rejects tokens without one", async () => {
    const staff = await t.auth.login("staff@t.dev", STAFF_PASSWORD);
    const claims = await verifySession(await tokenFor(staff));
    expect(claims).toEqual({ userId: t.staffId, organizationId: staff.organizationId, tokenVersion: staff.tokenVersion });

    const secret = new TextEncoder().encode(process.env.JWT_SECRET);
    const legacy = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(t.staffId).setExpirationTime("1h").sign(secret);
    const bogus = await new SignJWT({ ver: "0" }).setProtectedHeader({ alg: "HS256" }).setSubject(t.staffId).setExpirationTime("1h").sign(secret);
    expect(await verifySession(legacy)).toBeNull();
    expect(await verifySession(bogus)).toBeNull();
  });

  it("logout revokes every token signed before it", async () => {
    const staff = await t.auth.login("staff@t.dev", STAFF_PASSWORD);
    const before = await tokenFor(staff);
    expect((await actorFromToken(t, before))?.userId).toBe(t.staffId);

    await t.auth.logout(staff);
    expect(await actorFromToken(t, before)).toBeNull();

    const after = await tokenFor(await t.auth.login("staff@t.dev", STAFF_PASSWORD));
    expect((await actorFromToken(t, after))?.userId).toBe(t.staffId);
    expect(await actorFromToken(t, before)).toBeNull();
  });

  it("a password change by an admin revokes the user's existing sessions", async () => {
    const before = await tokenFor(await t.auth.login("staff@t.dev", STAFF_PASSWORD));
    const admin = await t.actor(t.adminId, "org-a");
    await t.users.update(admin, t.staffId, { password: "brand-new-pass" });

    expect(await actorFromToken(t, before)).toBeNull();
    const after = await tokenFor(await t.auth.login("staff@t.dev", "brand-new-pass"));
    expect((await actorFromToken(t, after))?.userId).toBe(t.staffId);
  });

  it("changing your own password revokes old tokens; a freshly built actor gets a working one", async () => {
    const admin = await t.actor(t.adminId, "org-a");
    const before = await tokenFor(admin);
    await t.users.update(admin, t.adminId, { password: "my-new-password" });

    expect(await actorFromToken(t, before)).toBeNull();
    const fresh = await t.auth.buildActor(t.adminId, admin.organizationId);
    expect(fresh?.tokenVersion).toBe(admin.tokenVersion + 1);
    expect((await actorFromToken(t, await tokenFor(fresh!)))?.userId).toBe(t.adminId);
  });

  it("other profile changes do not revoke sessions", async () => {
    const before = await tokenFor(await t.auth.login("staff@t.dev", STAFF_PASSWORD));
    const admin = await t.actor(t.adminId, "org-a");
    await t.users.update(admin, t.staffId, { name: "Renamed" });
    expect((await actorFromToken(t, before))?.name).toBe("Renamed");
  });
});

describe("login rate limiting", () => {
  let t: World;
  let auth: ReturnType<typeof createAuthService>;
  beforeEach(async () => {
    t = await setup();
    auth = createAuthService(t.store, t.authz, t.tenancy, {
      loginLimiter: createMemoryRateLimiter({ max: 3, windowMs: 60_000 }),
    });
  });

  it("blocks a client after too many failures for one account, even with the right password", async () => {
    for (let i = 0; i < 3; i++) {
      await expect(auth.login("staff@t.dev", "wrong", "10.0.0.1")).rejects.toBeInstanceOf(UnauthorizedError);
    }
    const err = await auth.login("staff@t.dev", STAFF_PASSWORD, "10.0.0.1").catch((e) => e);
    expect(err).toBeInstanceOf(TooManyRequestsError);
    expect(err.status).toBe(429);
    expect(err.retryAfterSeconds).toBeGreaterThan(0);
    // Another client, and another account, are not affected.
    await expect(auth.login("staff@t.dev", STAFF_PASSWORD, "10.0.0.2")).resolves.toMatchObject({ userId: t.staffId });
    await expect(auth.login("Staff@T.dev ", "wrong", "10.0.0.1")).rejects.toBeInstanceOf(TooManyRequestsError);
  });

  it("counts unknown emails too, and resets the counter on success", async () => {
    for (let i = 0; i < 3; i++) await expect(auth.login("ghost@t.dev", "x", "c")).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(auth.login("ghost@t.dev", "x", "c")).rejects.toBeInstanceOf(TooManyRequestsError);

    for (let i = 0; i < 2; i++) await expect(auth.login("staff@t.dev", "wrong", "c")).rejects.toBeInstanceOf(UnauthorizedError);
    await auth.login("staff@t.dev", STAFF_PASSWORD, "c");
    for (let i = 0; i < 3; i++) await expect(auth.login("staff@t.dev", "wrong", "c")).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(auth.login("staff@t.dev", STAFF_PASSWORD, "c")).rejects.toBeInstanceOf(TooManyRequestsError);
  });
});
