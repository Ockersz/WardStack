import { NextResponse } from "next/server";
import { currentActor } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { %%RES_CAMEL%%Service } from "@/server/resources";

export const GET = api(async () => {
  return { %%RES_CAMEL%%: await %%RES_CAMEL%%Service.list(await currentActor()) };
});

export const POST = api(async (request: Request) => {
  const actor = await currentActor();
  const %%ONE_CAMEL%% = await %%RES_CAMEL%%Service.create(actor, await readJson(request));
  return NextResponse.json({ %%ONE_CAMEL%% }, { status: 201 });
});
