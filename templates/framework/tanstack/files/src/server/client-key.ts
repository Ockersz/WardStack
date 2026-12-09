import { getRequest } from "@tanstack/react-start/server";

/**
 * Identifies the client for rate limiting: the first X-Forwarded-For address,
 * else X-Real-IP, else "local".
 *
 * Only trust these headers behind a reverse proxy that sets them (nginx, a
 * load balancer, your host). Exposed directly, a client could send a different
 * X-Forwarded-For on every request; the limiter key also contains the email,
 * so the cost is that one client could rotate keys, not that anyone is locked out.
 */
export function clientKeyFrom(h: Pick<Headers, "get">): string {
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const real = h.get("x-real-ip")?.trim();
  const key = forwarded || real || "local";
  return key.slice(0, 64);
}

/** Same, for server functions (reads the current request). */
export async function clientKey(): Promise<string> {
  return clientKeyFrom(getRequest().headers);
}
