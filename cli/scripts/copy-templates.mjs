// Copies ../templates and ../LICENSE into the package before `npm pack` / `npm publish`.
// (One source for each: both are gitignored here.)
import { copyFileSync, cpSync, existsSync, rmSync } from "node:fs";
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

const license = join(cliRoot, "..", "LICENSE");
if (!existsSync(license)) {
  console.error(`LICENSE not found at ${license}`);
  process.exit(1);
}
copyFileSync(license, join(cliRoot, "LICENSE"));
console.log("Copied LICENSE");
