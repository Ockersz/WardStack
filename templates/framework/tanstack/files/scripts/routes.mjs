/**
 * npm run routes (also runs before `npm run typecheck`)
 *
 * Writes src/routeTree.gen.ts with TanStack Start's own generator, exactly as
 * `vite dev` and `vite build` do, so `tsc` can typecheck a fresh checkout
 * before the app has ever been started. Starts Vite without listening, waits
 * for the file, then exits.
 */
import { existsSync, rmSync } from "node:fs";
import { createServer } from "vite";

const file = "src/routeTree.gen.ts";
rmSync(file, { force: true });
const server = await createServer({ logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
for (let i = 0; i < 300 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 100));
await server.close();
if (!existsSync(file)) {
  console.error(`${file} was not generated.`);
  process.exit(1);
}
