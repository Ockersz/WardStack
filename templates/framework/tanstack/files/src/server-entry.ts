import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { getDbEnv } from "@/server/db";
import { getEnv } from "@/wardstack/env";

/*
 * Server entry. Runs once when the server loads (`npm start`, or the first
 * request in `npm run dev`): fail fast if any required env var is missing.
 * `npm run build` does not run it, so building needs no database or secrets.
 */
getEnv();
getDbEnv();

export default createServerEntry({
  fetch(request) {
    return handler.fetch(request);
  },
});
