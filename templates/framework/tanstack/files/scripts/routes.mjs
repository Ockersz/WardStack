/**
 * npm run routes (also runs before `npm run typecheck`)
 *
 * Writes src/routeTree.gen.ts with TanStack Start's own generator, exactly as
 * `vite dev` and `vite build` do, so `tsc` can typecheck a fresh checkout
 * before the app has ever been started. Starts Vite without listening, waits
 * for the file, then exits.
 */
import { spawnSync } from "node:child_process";
import { existsSync, rmSync } from "node:fs";

// On Windows, a lower-case drive letter (`c:\...`) makes Vite see the project
// under two spellings (see scripts/vite.mjs): run again from `C:\...` instead.
const cwd = process.cwd();
if (/^[a-z]:/.test(cwd)) {
  const upper = cwd[0].toUpperCase() + cwd.slice(1);
  const result = spawnSync(process.execPath, [process.argv[1].replace(/^[a-z](?=:)/, (d) => d.toUpperCase())], { cwd: upper, stdio: "inherit" });
  process.exit(result.status ?? 1);
}
const { createServer } = await import("vite");

const file = "src/routeTree.gen.ts";
rmSync(file, { force: true });
const server = await createServer({ logLevel: "error", server: { middlewareMode: true, hmr: false, watch: null } });
for (let i = 0; i < 300 && !existsSync(file); i++) await new Promise((r) => setTimeout(r, 100));
await server.close();
if (!existsSync(file)) {
  console.error(`${file} was not generated.`);
  process.exit(1);
}
