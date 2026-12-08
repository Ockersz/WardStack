/**
 * npm test -> node scripts/vitest.mjs run
 *
 * Starts Vitest from a normalized working directory. On Windows, a terminal
 * opened at `c:\...` (lower-case drive letter) makes Vitest load its runner
 * twice, and every suite fails with
 * "Cannot read properties of undefined (reading 'config')".
 * Elsewhere this is a plain pass-through.
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";

const upperDrive = (p) => p.replace(/^[a-z](?=:)/, (d) => d.toUpperCase());
const cwd = upperDrive(process.cwd());
const bin = join(cwd, "node_modules", "vitest", "vitest.mjs");
const result = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(result.status ?? 1);
