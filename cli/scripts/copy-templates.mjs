// Copies ../templates into the package before `npm pack` / `npm publish`.
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const cliRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(cliRoot, "..", "templates");
const target = join(cliRoot, "templates");

if (!existsSync(source)) {
  console.error(`Templates not found at ${source}`);
  process.exit(1);
}
rmSync(target, { recursive: true, force: true });
cpSync(source, target, { recursive: true });
console.log(`Copied templates -> ${target}`);
