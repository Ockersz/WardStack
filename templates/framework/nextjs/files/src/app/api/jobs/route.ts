import { NextResponse } from "next/server";
import { currentActor } from "@/server/guard";
import { api, readJson } from "@/server/http";
import { jobsService } from "@/server/services";

export const GET = api(async () => {
  return { jobs: await jobsService.list(await currentActor()) };
});

/** Body: { title, customerName, address, scheduledFor?, priceCents?, assigneeId?, notes? } */
export const POST = api(async (request: Request) => {
  const actor = await currentActor();
  const job = await jobsService.create(actor, await readJson(request));
  return NextResponse.json({ job }, { status: 201 });
});
