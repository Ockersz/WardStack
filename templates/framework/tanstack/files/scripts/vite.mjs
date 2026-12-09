/**
 * npm run dev   -> node scripts/vite.mjs dev
 * npm run build -> node scripts/vite.mjs build
 *
 * Starts Vite from a normalized working directory. On Windows, a terminal
 * opened at `c:\...` (lower-case drive letter) makes Vite and TanStack Start
 * see the same files under two spellings: `@/` imports stop resolving and pages
 * answer 404 or 500 in development. Elsewhere this is a plain pass-through.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const upperDrive = (p) => p.replace(/^[a-z](?=:)/, (d) => d.toUpperCase());
const cwd = upperDrive(process.cwd());
const bin = join(cwd, "node_modules", "vite", "bin", "vite.js");
const result = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(result.status ?? 1);
