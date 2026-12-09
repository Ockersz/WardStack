import { createFileRoute } from "@tanstack/react-router";
import { clientKeyFrom } from "@/server/client-key";
import { startSession } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { authService } from "@/server/services";
import { tenancy } from "@/server/tenancy";

/**
 * POST { email, password } -> sets the session cookie (for the user's default organization).
 * 401 for bad credentials; 429 + Retry-After after too many failures from this client for this email.
 */
export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      POST: api(async ({ request }: { request: Request }) => {
        const body = (await readJson(request)) as { email?: unknown; password?: unknown } | null;
        const actor = await authService.login(body?.email, body?.password, clientKeyFrom(request.headers));
        await startSession(actor);
        return {
          user: { id: actor.userId, email: actor.email, name: actor.name },
          organization: await tenancy.getOrganization(actor.scope),
          roles: actor.roles,
          capabilities: [...actor.capabilities],
        };
      }),
    },
  },
});
