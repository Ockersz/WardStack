/**
 * The CLI without a terminal, as CI scripts, tutorials and AI agents run it:
 * every choice from flags, no prompt, a non-zero exit and a clear message on
 * bad input. Runs src/index.ts through tsx with stdin closed, so a prompt
 * would fail the test instead of waiting.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { cleanup } from "./helpers.js";

const entry = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "index.ts");
// tsx's loader, resolved from this repository: the CLI runs in a temp folder.
const tsxLoader = import.meta.resolve("tsx");
const work = mkdtempSync(join(tmpdir(), "wardstack-cli-"));
after(() => cleanup(work));

function cli(...args: string[]) {
  const res = spawnSync(process.execPath, ["--import", tsxLoader, entry, ...args], {
    cwd: work,
    input: "",
    encoding: "utf8",
    timeout: 60_000,
    env: { ...process.env, NO_COLOR: "1", CI: "1" },
  });
  return { status: res.status, out: `${res.stdout}${res.stderr}` };
}

const record = (dir: string) => JSON.parse(readFileSync(join(work, dir, "wardstack.json"), "utf8")) as { selection: Record<string, string> };
const config = (dir: string) => readFileSync(join(work, dir, "wardstack.config.ts"), "utf8");
const NO_SIDE_EFFECTS = ["--no-install", "--no-git"];

describe("CLI flags (non-interactive)", () => {
  it("--help documents a flag for every axis and the brand", () => {
    const { status, out } = cli("--help");
    assert.equal(status, 0);
    for (const flag of ["--framework", "--ui", "--db", "--auth", "--tenancy", "--brand", "--color", "--yes", "--no-install", "--no-git"]) {
      assert.ok(out.includes(flag), flag);
    }
  });

  it("takes every axis and the brand from flags, with no prompt", () => {
    const { status, out } = cli(
      "flags-app",
      "--framework", "tanstack",
      "--ui", "vanilla",
      "--db", "sqlite",
      "--auth", "rebac",
      "--tenancy", "multi",
      "--brand", "Acme Field Ops",
      "--color", "#7c3aed",
      "--yes",
      ...NO_SIDE_EFFECTS,
    );
    assert.equal(status, 0, out);
    assert.deepEqual(record("flags-app").selection, { framework: "tanstack", ui: "vanilla", db: "sqlite", auth: "rebac", tenancy: "multi" });
    assert.match(config("flags-app"), /name: "Acme Field Ops"/);
    assert.match(config("flags-app"), /primary: "#7c3aed"/);
  });

  it("--yes alone uses the defaults and a brand from the directory name", () => {
    const { status, out } = cli("field-ops", "-y", ...NO_SIDE_EFFECTS);
    assert.equal(status, 0, out);
    assert.deepEqual(record("field-ops").selection, { framework: "nextjs", ui: "tailwind", db: "postgres", auth: "rbac", tenancy: "single" });
    assert.match(config("field-ops"), /name: "Field Ops"/);
  });

  it("without a terminal it never prompts, even without --yes", () => {
    const { status, out } = cli("no-tty-app", "--db", "sqlite", ...NO_SIDE_EFFECTS);
    assert.equal(status, 0, out);
    assert.equal(record("no-tty-app").selection.db, "sqlite");
  });

  it("--multi-tenant is --tenancy multi, and conflicts with --tenancy single", () => {
    assert.equal(cli("mt-app", "--multi-tenant", "-y", ...NO_SIDE_EFFECTS).status, 0);
    assert.equal(record("mt-app").selection.tenancy, "multi");
    const conflict = cli("mt-bad", "--multi-tenant", "--tenancy", "single", "-y", ...NO_SIDE_EFFECTS);
    assert.equal(conflict.status, 1);
    assert.match(conflict.out, /conflicts/);
  });

  const failures: [string, string[], RegExp][] = [
    ["an unknown option id", ["--ui", "bootstrap"], /Unknown ui "bootstrap"\. Available: tailwind, mui, vanilla/],
    ["a planned option", ["--framework", "turborepo"], /on the roadmap but not released yet/],
    ["an invalid color", ["--color", "teal"], /Invalid color/],
    ["an invalid brand name", ["--brand", "<script>"], /Invalid brand name/],
    ["an unknown flag", ["--frameworks", "nextjs"], /Unknown option '--frameworks'/],
  ];
  for (const [name, args, message] of failures) {
    it(`exits 1 on ${name}`, () => {
      const { status, out } = cli(`bad-${name.replace(/\W+/g, "-")}`, ...args, "-y", ...NO_SIDE_EFFECTS);
      assert.equal(status, 1, out);
      assert.match(out, message);
    });
  }

  it("exits 1 instead of writing into a non-empty directory", () => {
    mkdirSync(join(work, "taken"));
    writeFileSync(join(work, "taken", "keep.txt"), "mine");
    const { status, out } = cli("taken", "-y", ...NO_SIDE_EFFECTS);
    assert.equal(status, 1);
    assert.match(out, /already exists and is not empty/);
    assert.equal(readFileSync(join(work, "taken", "keep.txt"), "utf8"), "mine");
  });
});
