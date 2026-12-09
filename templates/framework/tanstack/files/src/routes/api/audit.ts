import { createFileRoute } from "@tanstack/react-router";
import { currentActor } from "@/server/guard";
import { api } from "@/server/http";
import { auditService } from "@/server/services";

/**
 * GET /api/audit?action=job:create&resourceType=job&limit=50
 * Needs audit:view (403 otherwise). Only the active organization's entries,
 * newest first. Unknown filter values -> 400.
 */
export const Route = createFileRoute("/api/audit")({
  server: {
    handlers: {
      GET: api(async ({ request }: { request: Request }) => {
        const params = new URL(request.url).searchParams;
        const entries = await auditService.list(await currentActor(), {
          action: params.get("action") ?? undefined,
          resourceType: params.get("resourceType") ?? undefined,
          limit: params.get("limit") ?? undefined,
        });
        return { entries };
      }),
    },
  },
});
