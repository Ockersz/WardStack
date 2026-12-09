import { createFileRoute } from "@tanstack/react-router";
import { currentActor } from "@/server/guard";
import { api } from "@/server/http";
import { jobsService } from "@/server/services";

export const Route = createFileRoute("/api/jobs/$id/complete")({
  server: {
    handlers: {
      POST: api(async ({ params }: { params: { id: string } }) => ({ job: await jobsService.complete(await currentActor(), params.id) })),
    },
  },
});
