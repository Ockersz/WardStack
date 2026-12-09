import { organizationIdOf } from "../../tenancy/scope";
import type { AuthModel, DataStore, TenancyRuntime } from "../contracts";
import { ForbiddenError, UnauthorizedError, ValidationError } from "../errors";
import { timingDummyHash, verifyPassword } from "../password";
import type { Actor } from "../permissions";
import { loginRateLimitKey, type RateLimiter } from "../rate-limit";
import { auditBy } from "./audit";

export interface AuthServiceOptions {
  /**
   * Limits FAILED logins per (client, email). Omit to disable (unit tests).
   * The framework passes the client key (IP address) to login().
   */
  loginLimiter?: RateLimiter;
}

const INVALID = "Invalid email or password.";

export function createAuthService(store: DataStore, authz: AuthModel, tenancy: TenancyRuntime, options: AuthServiceOptions = {}) {
  const { loginLimiter } = options;
  /** Password check (no rate limiting: only login() calls it). */
  async function verifyLogin(email: unknown, password: unknown): Promise<Actor> {
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      throw new UnauthorizedError(INVALID);
    }
    const user = await store.users.findByEmail(email.trim().toLowerCase());
    if (!user) {
      await verifyPassword(password, await timingDummyHash());
      throw new UnauthorizedError(INVALID);
    }
    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok || !user.isActive) throw new UnauthorizedError(INVALID);
    const actor = await service.buildActor(user.id);
    if (!actor) throw new UnauthorizedError("Your account has no active organization. Ask an administrator for access.");
    return actor;
  }

  const service = {
    /**
     * Verifies the password and returns the actor in their default scope.
     * Same error and similar timing for unknown email, wrong password and inactive user.
     * Failed attempts are rate limited per (clientKey, email) when a loginLimiter is configured:
     * once blocked, even the right password gets 429 until the window ends.
     */
    async login(email: unknown, password: unknown, clientKey = "local"): Promise<Actor> {
      const limitKey = loginRateLimitKey(clientKey, email);
      // Refuse before checking the password, so a blocked client learns nothing.
      await loginLimiter?.check(limitKey);
      try {
        const actor = await verifyLogin(email, password);
        await loginLimiter?.reset(limitKey);
        // Only successful logins are audited: failures are unauthenticated and
        // could be used to flood the table (they are rate limited instead).
        await store.audit.record(actor.scope, auditBy(actor, { action: "auth:login", resourceType: "session", ipAddress: clientKey }));
        return actor;
      } catch (error) {
        if (error instanceof UnauthorizedError) await loginLimiter?.fail(limitKey);
        throw error;
      }
    },

    /**
     * Revokes every session of this user (server-side): the next request with
     * any token signed before now is treated as logged out.
     */
    // wardstack-allow service-permission: acts only on the caller's own session; every signed-in user may log out.
    async logout(actor: Actor, clientKey?: string): Promise<void> {
      await store.users.bumpTokenVersion(actor.userId);
      await store.audit.record(actor.scope, auditBy(actor, { action: "auth:logout", resourceType: "session", ipAddress: clientKey ?? null }));
    },

    /**
     * Runs on EVERY request. Loads the user and verifies, in the database, that
     * they are active and a member of the requested organization. If that
     * membership was revoked, falls back to another active membership; with
     * none left, returns null (treated as logged out).
     */
    async buildActor(userId: string, requestedOrganizationId: string | null = null, tokenVersion?: number): Promise<Actor | null> {
      const user = await store.users.findById(userId);
      if (!user || !user.isActive) return null;
      // Fail closed: a token from before a logout or password change is revoked.
      if (tokenVersion !== undefined && user.tokenVersion !== tokenVersion) return null;
      const scope =
        (requestedOrganizationId ? await tenancy.membershipScope(user.id, requestedOrganizationId) : null) ??
        (await tenancy.defaultScope(user.id));
      if (!scope) return null;
      const [capabilities, roles] = await Promise.all([authz.getCapabilities(scope, user.id), authz.getUserRoles(scope, user.id)]);
      return {
        userId: user.id,
        email: user.email,
        name: user.name,
        scope,
        organizationId: organizationIdOf(scope),
        roles,
        capabilities: new Set(capabilities),
        tokenVersion: user.tokenVersion,
      };
    },

    /**
     * Context switch. Verifies membership on the server; the caller must then
     * issue a NEW session cookie for the returned actor.
     */
    // wardstack-allow service-permission: the check is the membership lookup below (403 for non-members).
    async switchOrganization(actor: Actor, organizationId: unknown, clientKey?: string): Promise<Actor> {
      if (typeof organizationId !== "string" || !organizationId) {
        throw new ValidationError({ organizationId: "Choose an organization." });
      }
      const scope = await tenancy.membershipScope(actor.userId, organizationId);
      if (!scope) throw new ForbiddenError(undefined, "You are not a member of that organization.");
      const next = await service.buildActor(actor.userId, organizationId);
      if (!next || next.organizationId !== organizationId) {
        throw new ForbiddenError(undefined, "You are not a member of that organization.");
      }
      // Recorded in the organization being entered.
      await store.audit.record(
        next.scope,
        auditBy(next, {
          action: "auth:org_switch",
          resourceType: "session",
          changes: { fromOrganizationId: actor.organizationId, toOrganizationId: next.organizationId },
          ipAddress: clientKey ?? null,
        }),
      );
      return next;
    },
  };
  return service;
}

export type AuthService = ReturnType<typeof createAuthService>;
