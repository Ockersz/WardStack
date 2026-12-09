import { createFileRoute } from "@tanstack/react-router";
import { clientKeyFrom } from "@/server/client-key";
import { currentActor, startSession } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { authService } from "@/server/services";
import { tenancy } from "@/server/tenancy";

/**
 * POST { organizationId } -> switches the active organization.
 * 403 if the user is not an active member of it. Issues a new session cookie.
 */
export const Route = createFileRoute("/api/auth/organization")({
  server: {
    handlers: {
      POST: api(async ({ request }: { request: Request }) => {
        const actor = await currentActor();
        const body = (await readJson(request)) as { organizationId?: unknown } | null;
        const next = await authService.switchOrganization(actor, body?.organizationId, clientKeyFrom(request.headers));
        await startSession(next);
        return {
          organization: await tenancy.getOrganization(next.scope),
          roles: next.roles,
          capabilities: [...next.capabilities],
        };
      }),
    },
  },
});
