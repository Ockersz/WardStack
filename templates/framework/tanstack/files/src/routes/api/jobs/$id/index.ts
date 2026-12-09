import { createFileRoute } from "@tanstack/react-router";
import { currentActor } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { jobsService } from "@/server/services";

type Ctx = { request: Request; params: { id: string } };

export const Route = createFileRoute("/api/jobs/$id/")({
  server: {
    handlers: {
      GET: api(async ({ params }: Ctx) => ({ job: await jobsService.get(await currentActor(), params.id) })),
      /** Partial update. `priceCents` needs jobs:edit_pricing; other fields need jobs:edit. */
      PATCH: api(async ({ request, params }: Ctx) => {
        const actor = await currentActor();
        return { job: await jobsService.update(actor, params.id, await readJson(request)) };
      }),
    },
  },
});
