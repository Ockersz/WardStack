/**
 * Wires core services to whichever adapters were generated.
 * Pages, server actions and API routes import services from here.
 */
import { authz } from "@/server/authz";
import { store } from "@/server/db";
import { tenancy } from "@/server/tenancy";
import { createAuditService } from "@/wardstack/services/audit";
import { createAuthService } from "@/wardstack/services/auth";
import { createJobsService } from "@/wardstack/services/jobs";
import { createUsersService } from "@/wardstack/services/users";
import { createMemoryRateLimiter, LOGIN_RATE_LIMIT } from "@/wardstack/rate-limit";

/**
 * Failed-login limiter for this server process. With several instances behind
 * a load balancer, implement RateLimiter on a shared store (e.g. Redis) instead.
 * Kept on globalThis so dev hot reloads do not reset it.
 */
const g = globalThis as unknown as { __wardstackLoginLimiter?: ReturnType<typeof createMemoryRateLimiter> };
export const loginLimiter = (g.__wardstackLoginLimiter ??= createMemoryRateLimiter(LOGIN_RATE_LIMIT));

export const authService = createAuthService(store, authz, tenancy, { loginLimiter });
export const jobsService = createJobsService(store, authz);
export const usersService = createUsersService(store, authz, tenancy);
export const auditService = createAuditService(store);
