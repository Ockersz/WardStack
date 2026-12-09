import { vi } from "vitest";

/**
 * Unit tests only (vitest.config.mts `setupFiles`): bcrypt hashes at cost 4
 * instead of 12. bcryptjs is pure JavaScript, so cost 12 takes a few hundred
 * milliseconds per hash, which makes the suite slow and lets busy machines hit
 * test timeouts. Application code never loads this file: src/wardstack/password.ts
 * still hashes at cost 12 everywhere else.
 */
vi.mock("bcryptjs", async (importOriginal) => {
  const real = await importOriginal<typeof import("bcryptjs")>();
  const hash = ((plain: string) => real.hash(plain, 4)) as typeof real.hash;
  return { ...real, hash, default: { ...real.default, hash } };
});
