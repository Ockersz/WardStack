import { createFileRoute } from "@tanstack/react-router";
import { currentActor } from "@/server/guard";
import { api } from "@/server/http";
import { tenancy } from "@/server/tenancy";

/**
 * The current user, their active organization (null in single-tenant projects),
 * the organizations they can switch to, and their flattened capabilities.
 */
export const Route = createFileRoute("/api/auth/me")({
  server: {
    handlers: {
      GET: api(async () => {
        const actor = await currentActor();
        const [organization, organizations] = await Promise.all([
          tenancy.getOrganization(actor.scope),
          tenancy.listOrganizations(actor.userId),
        ]);
        return {
          user: { id: actor.userId, email: actor.email, name: actor.name },
          organization,
          organizations,
          roles: actor.roles,
          capabilities: [...actor.capabilities],
        };
      }),
    },
  },
});
