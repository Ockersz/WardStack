import { currentActor } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { jobsService } from "@/server/services";

type Ctx = { params: Promise<{ id: string }> };

export const GET = api(async (_request: Request, { params }: Ctx) => {
  const { id } = await params;
  return { job: await jobsService.get(await currentActor(), id) };
});

/** Partial update. `priceCents` needs jobs:edit_pricing; other fields need jobs:edit. */
export const PATCH = api(async (request: Request, { params }: Ctx) => {
  const { id } = await params;
  const actor = await currentActor();
  return { job: await jobsService.update(actor, id, await readJson(request)) };
});
