import { describe, expect, it } from "vitest";
import { TooManyRequestsError } from "./errors";
import { createMemoryRateLimiter, loginRateLimitKey } from "./rate-limit";

function clock(start = 1_000_000) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("createMemoryRateLimiter", () => {
  it("allows attempts under the threshold", async () => {
    const limiter = createMemoryRateLimiter({ max: 3, windowMs: 60_000 });
    for (let i = 0; i < 2; i++) {
      await limiter.check("k");
      await limiter.fail("k");
    }
    await expect(limiter.check("k")).resolves.toBeUndefined();
  });

  it("refuses with 429 and retryAfterSeconds once the threshold is reached", async () => {
    const c = clock();
    const limiter = createMemoryRateLimiter({ max: 3, windowMs: 60_000, now: c.now });
    for (let i = 0; i < 3; i++) await limiter.fail("k");
    c.advance(15_000);
    const err = await limiter.check("k").catch((e) => e);
    expect(err).toBeInstanceOf(TooManyRequestsError);
    expect(err.status).toBe(429);
    expect(err.retryAfterSeconds).toBe(45);
    await expect(limiter.check("other")).resolves.toBeUndefined();
  });

  it("resets on success", async () => {
    const limiter = createMemoryRateLimiter({ max: 2, windowMs: 60_000 });
    await limiter.fail("k");
    await limiter.fail("k");
    await expect(limiter.check("k")).rejects.toBeInstanceOf(TooManyRequestsError);
    await limiter.reset("k");
    await expect(limiter.check("k")).resolves.toBeUndefined();
  });

  it("expires after the window elapses", async () => {
    const c = clock();
    const limiter = createMemoryRateLimiter({ max: 2, windowMs: 60_000, now: c.now });
    await limiter.fail("k");
    await limiter.fail("k");
    await expect(limiter.check("k")).rejects.toBeInstanceOf(TooManyRequestsError);
    c.advance(60_000);
    await expect(limiter.check("k")).resolves.toBeUndefined();
    await limiter.fail("k");
    await expect(limiter.check("k")).resolves.toBeUndefined();
  });

  it("keeps memory bounded under a flood of distinct keys", async () => {
    const c = clock();
    const limiter = createMemoryRateLimiter({ max: 5, windowMs: 60_000, maxKeys: 100, now: c.now });
    for (let i = 0; i < 1_000; i++) await limiter.fail(`flood-${i}`);
    expect(limiter.size).toBeLessThanOrEqual(100);
    c.advance(60_001);
    await limiter.fail("fresh");
    expect(limiter.size).toBe(1);
  });

  it("builds keys per client and normalized email", () => {
    expect(loginRateLimitKey("1.2.3.4", "  Admin@Demo.com ")).toBe(loginRateLimitKey("1.2.3.4", "admin@demo.com"));
    expect(loginRateLimitKey("1.2.3.4", "a@b.c")).not.toBe(loginRateLimitKey("5.6.7.8", "a@b.c"));
  });
});
