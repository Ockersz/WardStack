import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { clientKey } from "@/server/client-key";
import { authService } from "@/server/services";
import { UnauthorizedError } from "@/wardstack/errors";
import { can, type Actor, type PermissionSlug } from "@/wardstack/permissions";
import {
  clearedSessionCookieOptions,
  sessionCookieName,
  sessionCookieOptions,
  signSession,
  verifySession,
} from "@/wardstack/session";

/**
 * Server-side auth for Next.js. Same signatures in every framework adapter:
 *   getActor()                -> Actor | null
 *   requireUser()             -> Actor (pages: redirects to /login)
 *   requirePermission(slug)   -> Actor (pages: redirects to /forbidden)
 *   currentActor()            -> Actor (actions/API: throws UnauthorizedError)
 *   startSession(actor)       -> sets a new cookie: user id + organization claim
 *   endSession()              -> clears the cookie
 * Services enforce permissions again on every call, so actions and API
 * routes are protected even if a page check is missed.
 */
export const getActor = cache(async (): Promise<Actor | null> => {
  const token = (await cookies()).get(sessionCookieName())?.value;
  const claims = await verifySession(token);
  if (!claims) return null;
  // Membership in the claimed organization, and the token version (revocation),
  // are re-verified in the database on every request.
  return authService.buildActor(claims.userId, claims.organizationId, claims.tokenVersion);
});

export async function requireUser(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/login");
  return actor;
}

export async function requirePermission(slug: PermissionSlug): Promise<Actor> {
  const actor = await requireUser();
  if (!can(actor, slug)) redirect("/forbidden");
  return actor;
}

export async function currentActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) throw new UnauthorizedError();
  return actor;
}

/** Issues a NEW session cookie for this actor (after login, an organization switch or your own password change). */
export async function startSession(actor: Actor): Promise<void> {
  const token = await signSession({ userId: actor.userId, organizationId: actor.organizationId, tokenVersion: actor.tokenVersion });
  (await cookies()).set(sessionCookieName(), token, sessionCookieOptions());
}

/**
 * Logs out: revokes every session token of the current user on the server
 * (a captured cookie stops working too), then clears the cookie. The cookie is
 * overwritten with the same attributes; a bare delete() would be ignored for a __Host- cookie.
 */
export async function endSession(): Promise<void> {
  const actor = await getActor();
  if (actor) await authService.logout(actor, await clientKey());
  (await cookies()).set(sessionCookieName(), "", clearedSessionCookieOptions());
}
