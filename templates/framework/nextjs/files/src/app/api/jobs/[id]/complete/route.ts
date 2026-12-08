import { currentActor } from "@/server/guard";
import { api } from "@/server/http";
import { jobsService } from "@/server/services";

export const POST = api(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return { job: await jobsService.complete(await currentActor(), id) };
});
