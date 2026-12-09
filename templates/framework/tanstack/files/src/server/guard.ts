import { redirect } from "@tanstack/react-router";
import { getCookie, getRequest, setCookie } from "@tanstack/react-start/server";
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
 * Server-side auth for TanStack Start. Same signatures in every framework adapter:
 *   getActor()                -> Actor | null
 *   requireUser()             -> Actor (page loaders: redirects to /login)
 *   requirePermission(slug)   -> Actor (page loaders: redirects to /forbidden)
 *   currentActor()            -> Actor (server functions/API: throws UnauthorizedError)
 *   startSession(actor)       -> sets a new cookie: user id + organization claim
 *   endSession()              -> clears the cookie
 * Call these only on the server: inside server functions, server routes or
 * middleware. Services enforce permissions again on every call.
 */

/** One actor lookup per request (like React's cache() in Next.js). */
const actorsByRequest = new WeakMap<Request, Promise<Actor | null>>();

export function getActor(): Promise<Actor | null> {
  const request = getRequest();
  let actor = actorsByRequest.get(request);
  if (!actor) {
    actor = loadActor();
    actorsByRequest.set(request, actor);
  }
  return actor;
}

async function loadActor(): Promise<Actor | null> {
  const claims = await verifySession(getCookie(sessionCookieName()));
  if (!claims) return null;
  // Membership in the claimed organization, and the token version (revocation),
  // are re-verified in the database on every request.
  return authService.buildActor(claims.userId, claims.organizationId, claims.tokenVersion);
}

export async function requireUser(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) throw redirect({ to: "/login" });
  return actor;
}

export async function requirePermission(slug: PermissionSlug): Promise<Actor> {
  const actor = await requireUser();
  if (!can(actor, slug)) throw redirect({ to: "/forbidden" });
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
  setCookie(sessionCookieName(), token, sessionCookieOptions());
}

/**
 * Logs out: revokes every session token of the current user on the server
 * (a captured cookie stops working too), then clears the cookie. The cookie is
 * overwritten with the same attributes; a bare delete would be ignored for a __Host- cookie.
 */
export async function endSession(): Promise<void> {
  const actor = await getActor();
  if (actor) await authService.logout(actor, await clientKey());
  setCookie(sessionCookieName(), "", clearedSessionCookieOptions());
}
