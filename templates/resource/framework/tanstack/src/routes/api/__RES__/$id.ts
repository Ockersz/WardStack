import { createFileRoute } from "@tanstack/react-router";
import { currentActor } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { %%RES_CAMEL%%Service } from "@/server/resources";

type Ctx = { request: Request; params: { id: string } };

export const Route = createFileRoute("/api/%%RES%%/$id")({
  server: {
    handlers: {
      GET: api(async ({ params }: Ctx) => ({ %%ONE_CAMEL%%: await %%RES_CAMEL%%Service.get(await currentActor(), params.id) })),
      /** Partial update. Guarded fields need their own permission; the rest need %%RES%%:edit. */
      PATCH: api(async ({ request, params }: Ctx) => {
        const actor = await currentActor();
        return { %%ONE_CAMEL%%: await %%RES_CAMEL%%Service.update(actor, params.id, await readJson(request)) };
      }),
      DELETE: api(async ({ params }: Ctx) => {
        await %%RES_CAMEL%%Service.delete(await currentActor(), params.id);
        return new Response(null, { status: 204 });
      }),
    },
  },
});
