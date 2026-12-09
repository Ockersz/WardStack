import { createFileRoute } from "@tanstack/react-router";
import { currentActor } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { jobsService } from "@/server/services";

export const Route = createFileRoute("/api/jobs/")({
  server: {
    handlers: {
      GET: api(async () => ({ jobs: await jobsService.list(await currentActor()) })),
      /** Body: { title, customerName, address, scheduledFor?, priceCents?, assigneeId?, notes? } */
      POST: api(async ({ request }: { request: Request }) => {
        const actor = await currentActor();
        const job = await jobsService.create(actor, await readJson(request));
        return Response.json({ job }, { status: 201 });
      }),
    },
  },
});
