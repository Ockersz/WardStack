import { createFileRoute } from "@tanstack/react-router";
import { currentActor } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { %%RES_CAMEL%%Service } from "@/server/resources";

export const Route = createFileRoute("/api/%%RES%%/")({
  server: {
    handlers: {
      GET: api(async () => ({ %%RES_CAMEL%%: await %%RES_CAMEL%%Service.list(await currentActor()) })),
      POST: api(async ({ request }: { request: Request }) => {
        const actor = await currentActor();
        const %%ONE_CAMEL%% = await %%RES_CAMEL%%Service.create(actor, await readJson(request));
        return Response.json({ %%ONE_CAMEL%% }, { status: 201 });
      }),
    },
  },
});
