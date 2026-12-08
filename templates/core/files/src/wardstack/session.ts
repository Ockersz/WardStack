import { SignJWT, jwtVerify } from "jose";
import { getEnv } from "./env";

/**
 * Session token (HS256 JWT) carried in an HttpOnly cookie. It holds the user
 * id (`sub`), the session version (`ver`) and, in multi-tenant projects, the
 * active organization (`org`). On every request the user, `isActive`,
 * membership and capabilities are loaded from the database, and `ver` must
 * equal the user's current `tokenVersion`: bumping it (logout, password
 * change) revokes every token signed before, without a server-side session store.
 */

/**
 * Production uses the `__Host-` prefix (OWASP): browsers only accept it with
 * Secure, Path=/ and no Domain, so a subdomain or an http page cannot set or
 * overwrite the session cookie. Development keeps the plain name because
 * http://localhost cookies are not Secure.
 */
export function sessionCookieName(): string {
  return getEnv().NODE_ENV === "production" ? "__Host-ws_session" : "ws_session";
}

function secretKey(): Uint8Array {
  return new TextEncoder().encode(getEnv().JWT_SECRET);
}

export interface SessionClaims {
  userId: string;
  /** Active organization (multi-tenant). Re-verified against the database on every request. */
  organizationId: string | null;
  /** Must equal the user's current tokenVersion, or the session is revoked. */
  tokenVersion: number;
}

/** A new token is signed at login, on every organization switch and after changing your own password. */
export async function signSession({ userId, organizationId, tokenVersion }: SessionClaims): Promise<string> {
  const ttlHours = getEnv().SESSION_TTL_HOURS;
  return new SignJWT({ ver: tokenVersion, ...(organizationId ? { org: organizationId } : {}) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${ttlHours}h`)
    .sign(secretKey());
}

/** Returns the claims, or null for a missing, expired, tampered or version-less token. */
export async function verifySession(token: string | undefined | null): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    const ver = payload.ver;
    if (typeof ver !== "number" || !Number.isSafeInteger(ver) || ver < 0) return null;
    return {
      userId: payload.sub,
      organizationId: typeof payload.org === "string" && payload.org ? payload.org : null,
      tokenVersion: ver,
    };
  } catch {
    return null;
  }
}

export interface SessionCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "strict";
  path: "/";
  maxAge: number;
}

/**
 * HttpOnly + SameSite=Strict + Path=/ always; Secure in production.
 * Never add a `domain`: it would break the `__Host-` prefix.
 */
export function sessionCookieOptions(): SessionCookieOptions {
  const env = getEnv();
  return {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: env.SESSION_TTL_HOURS * 60 * 60,
  };
}

/**
 * Options that delete the cookie. A `__Host-` cookie can only be replaced by a
 * Set-Cookie with the same Secure/Path attributes, so never clear it without them.
 */
export function clearedSessionCookieOptions(): SessionCookieOptions {
  return { ...sessionCookieOptions(), maxAge: 0 };
}
