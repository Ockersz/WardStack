import { endSession } from "@/server/guard";
import { api } from "@/server/http";

/** Revokes every session of the current user on the server, then clears the cookie. */
export const POST = api(async () => {
  await endSession();
  return { ok: true };
});
