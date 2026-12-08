/**
 * Login brute-force protection (OWASP: limit failed authentication attempts).
 * Pure TypeScript, no dependencies. The in-memory limiter protects a single
 * server process; deployments with several instances implement `RateLimiter`
 * on a shared store (e.g. Redis) and pass it to createAuthService().
 */
import { TooManyRequestsError } from "./errors";

export interface RateLimiter {
  /** Throws TooManyRequestsError (429) while `key` is blocked. */
  check(key: string): Promise<void>;
  /** Records one failure for `key`. */
  fail(key: string): Promise<void>;
  /** Clears `key` (e.g. after a successful login). */
  reset(key: string): Promise<void>;
}

export interface MemoryRateLimiterOptions {
  /** Failures allowed per window. The next attempt is refused. */
  max: number;
  windowMs: number;
  /**
   * Upper bound on tracked keys, so an attacker sending endless distinct keys
   * cannot exhaust memory. Expired entries are swept first; if the map is
   * still full, the oldest entries are evicted.
   */
  maxKeys?: number;
  /** Injectable clock for tests. */
  now?: () => number;
}

/** Fixed-window counter per key, with bounded memory. */
export function createMemoryRateLimiter({ max, windowMs, maxKeys = 10_000, now = Date.now }: MemoryRateLimiterOptions) {
  if (max < 1 || windowMs <= 0 || maxKeys < 1) throw new Error("Invalid rate limiter options.");
  const entries = new Map<string, { count: number; resetAt: number }>();

  const live = (key: string) => {
    const entry = entries.get(key);
    if (entry && entry.resetAt <= now()) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  };

  const makeRoom = () => {
    if (entries.size < maxKeys) return;
    const t = now();
    for (const [k, e] of entries) if (e.resetAt <= t) entries.delete(k);
    // Map iteration order is insertion order: the first keys are the oldest.
    for (const k of entries.keys()) {
      if (entries.size < maxKeys) break;
      entries.delete(k);
    }
  };

  const limiter: RateLimiter & { readonly size: number } = {
    async check(key) {
      const entry = live(key);
      if (entry && entry.count >= max) {
        throw new TooManyRequestsError(Math.max(1, Math.ceil((entry.resetAt - now()) / 1000)));
      }
    },
    async fail(key) {
      const entry = live(key);
      if (entry) {
        entry.count += 1;
        return;
      }
      makeRoom();
      entries.set(key, { count: 1, resetAt: now() + windowMs });
    },
    async reset(key) {
      entries.delete(key);
    },
    get size() {
      return entries.size;
    },
  };
  return limiter;
}

/** Defaults for login: 10 failed attempts per 15 minutes per (client, email). */
export const LOGIN_RATE_LIMIT = { max: 10, windowMs: 15 * 60 * 1000 } as const;

/** Key for one client trying one account. The email is normalized like login does. */
export function loginRateLimitKey(clientKey: string, email: unknown): string {
  const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
  return `login:${clientKey || "unknown"}:${normalized}`;
}
