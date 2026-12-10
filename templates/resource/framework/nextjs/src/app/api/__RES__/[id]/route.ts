import { currentActor } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { %%RES_CAMEL%%Service } from "@/server/resources";

type Ctx = { params: Promise<{ id: string }> };

export const GET = api(async (_request: Request, { params }: Ctx) => {
  const { id } = await params;
  return { %%ONE_CAMEL%%: await %%RES_CAMEL%%Service.get(await currentActor(), id) };
});

/** Partial update. Guarded fields need their own permission; the rest need %%RES%%:edit. */
export const PATCH = api(async (request: Request, { params }: Ctx) => {
  const { id } = await params;
  const actor = await currentActor();
  return { %%ONE_CAMEL%%: await %%RES_CAMEL%%Service.update(actor, id, await readJson(request)) };
});

export const DELETE = api(async (_request: Request, { params }: Ctx) => {
  const { id } = await params;
  await %%RES_CAMEL%%Service.delete(await currentActor(), id);
  return new Response(null, { status: 204 });
});
