/**
 * The security check that ships in every generated project
 * (templates/core/files/scripts/check-security.mjs, `npm run check:security`).
 * Each rule must pass on real generated code and fire on a planted violation.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { compose } from "../src/compose.js";
import { findTemplatesRoot, KINDS, loadAdapters, type Adapter, type Kind } from "../src/registry.js";
import { cleanup } from "./helpers.js";

const VARS = {
  PROJECT_NAME: "sec-app",
  DB_NAME: "sec_app",
  BRAND_NAME: "Sec Brand",
  LOGO_TEXT: "SB",
  PRIMARY: "#0f766e",
  PRIMARY_FOREGROUND: "#ffffff",
  SIDEBAR_BG: "#051f2a",
  SIDEBAR_FOREGROUND: "#f8fafc",
  STACK_SUMMARY: "test stack",
};

const templatesRoot = findTemplatesRoot();
const dirs: string[] = [];
after(() => cleanup(...dirs));

function generate(selection: Record<Kind, string>): string {
  const all = loadAdapters(templatesRoot);
  const adapters = Object.fromEntries(KINDS.map((k) => [k, all[k].find((a) => a.id === selection[k])!])) as Record<Kind, Adapter>;
  const targetDir = mkdtempSync(join(tmpdir(), "wardstack-sec-"));
  dirs.push(targetDir);
  compose({ templatesRoot, targetDir, projectName: "sec-app", adapters, vars: VARS, cliVersion: "0.0.0" });
  return targetDir;
}

function check(dir: string) {
  const r = spawnSync(process.execPath, [join(dir, "scripts", "check-security.mjs"), dir], { encoding: "utf8" });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

/** Writes a file into the project, runs the check, then removes the file again. */
function withFile(dir: string, path: string, content: string) {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
  try {
    return check(dir);
  } finally {
    rmSync(full);
  }
}

const VIOLATIONS: { rule: string; path: string; content: string }[] = [
  { rule: "role-check", path: "src/app/planted.ts", content: 'export const isBoss = (r: string) => r === "MANAGER";\n' },
  { rule: "role-check", path: "src/app/planted2.ts", content: 'export const f = (roles: string[]) => roles.includes("ADMIN");\n' },
  { rule: "role-check", path: "src/server/planted.ts", content: 'export function g(r: string) {\n  switch (r) {\n    case "STAFF":\n      return 1;\n  }\n}\n' },
  {
    rule: "service-permission",
    path: "src/wardstack/services/planted.ts",
    content: [
      'import type { Actor } from "../permissions";',
      'import type { DataStore } from "../contracts";',
      "export function createPlantedService(store: DataStore) {",
      "  return {",
      "    async list(actor: Actor) {",
      "      return store.jobs.list(actor.scope);",
      "    },",
      "  };",
      "}",
      "",
    ].join("\n"),
  },
  {
    rule: "service-permission",
    path: "src/wardstack/services/planted-late.ts",
    content: [
      'import { assertCan, type Actor } from "../permissions";',
      'import type { DataStore } from "../contracts";',
      "export function createLateService(store: DataStore) {",
      "  return {",
      "    async list(actor: Actor) {",
      "      const jobs = await store.jobs.list(actor.scope);",
      '      assertCan(actor, "jobs:view");',
      "      return jobs;",
      "    },",
      "  };",
      "}",
      "",
    ].join("\n"),
  },
  { rule: "data-access", path: "src/app/planted.ts", content: 'import { store } from "@/server/db";\nexport const s = store;\n' },
  { rule: "data-access", path: "src/routes/planted.ts", content: 'import { eq } from "drizzle-orm";\nexport const e = eq;\n' },
  { rule: "data-access", path: "src/app/planted3.ts", content: 'import { jobs } from "@/server/db/schema/jobs";\nexport const j = jobs;\n' },
  { rule: "core-purity", path: "src/wardstack/planted.ts", content: 'import { cookies } from "next/headers";\nexport const c = cookies;\n' },
  { rule: "core-purity", path: "src/wardstack/services/planted-ui.ts", content: 'import { Button } from "@/ui";\nexport const b = Button;\n' },
  { rule: "ui-styling", path: "src/app/planted.tsx", content: 'export const X = () => <div className="p-4" />;\n' },
  { rule: "ui-styling", path: "src/routes/planted.tsx", content: "export const X = () => <div style={{ color: \"red\" }} />;\n" },
  { rule: "ui-styling", path: "src/app/planted.ts", content: 'export const brand = "#ff0000";\n' },
  { rule: "ui-styling", path: "src/app/planted2.tsx", content: 'import Box from "@mui/material/Box";\nexport const B = Box;\n' },
  { rule: "raw-html", path: "src/app/planted.tsx", content: "export const X = (h: string) => <div dangerouslySetInnerHTML={{ __html: h }} />;\n" },
  { rule: "dynamic-code", path: "src/server/planted.ts", content: "export const run = (s: string) => eval(s);\n" },
  { rule: "dynamic-code", path: "scripts/planted.mjs", content: 'export const f = new Function("return 1");\n' },
  { rule: "raw-sql", path: "src/server/db/planted.ts", content: 'import { sql } from "drizzle-orm";\nexport const q = (s: string) => sql.raw(s);\n' },
  { rule: "session-cookie", path: "src/server/planted.ts", content: 'export const name = "ws_session";\n' },
  { rule: "session-cookie", path: "src/app/planted.ts", content: 'declare const jar: { delete(n: string): void };\ndeclare function sessionCookieName(): string;\njar.delete(sessionCookieName());\n' },
  { rule: "tenant-scope", path: "src/server/db/schema/planted.ts", content: 'import { text } from "drizzle-orm/sqlite-core";\nexport const org = text("organization_id");\n' },
  { rule: "audit-append-only", path: "src/server/db/planted.ts", content: "declare const db: any; declare const auditLogs: any;\nexport const wipe = () => db.delete(auditLogs);\n" },
  { rule: "audit-append-only", path: "src/server/db/planted2.ts", content: 'export const q = "DELETE FROM audit_logs";\n' },
];

const COMBOS: Record<Kind, string>[] = [
  { framework: "nextjs", ui: "tailwind", db: "sqlite", auth: "rbac", tenancy: "multi" },
  { framework: "tanstack", ui: "tailwind", db: "postgres", auth: "rbac", tenancy: "single" },
  { framework: "tanstack", ui: "mui", db: "sqlite", auth: "abac", tenancy: "multi" },
  { framework: "nextjs", ui: "vanilla", db: "postgres", auth: "rebac", tenancy: "multi" },
];

for (const combo of COMBOS) {
  describe(`security check: ${Object.values(combo).join("-")}`, () => {
    const dir = generate(combo);

    it("passes on the generated project, listing the reviewed exceptions", () => {
      const r = check(dir);
      assert.equal(r.code, 0, r.out);
      assert.match(r.out, /security check passed/);
      assert.match(r.out, /service-permission {2}src\/wardstack\/services\/auth\.ts:\d+ {2}acts only on the caller's own session/);
    });

    it("runs before npm test and as npm run check:security", () => {
      const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { scripts: Record<string, string> };
      assert.equal(pkg.scripts["check:security"], "node scripts/check-security.mjs");
      assert.match(pkg.scripts.pretest ?? "", /check-security\.mjs/);
    });

    for (const v of VIOLATIONS) {
      it(`${v.rule}: catches ${v.path}`, () => {
        const r = withFile(dir, v.path, v.content);
        assert.equal(r.code, 1, `expected a ${v.rule} finding:\n${r.out}`);
        assert.match(r.out, new RegExp(`${v.rule} {2}${v.path.replace(/[.]/g, "\\.")}:\\d+`), r.out);
      });
    }

    it("ignores violations inside comments", () => {
      const r = withFile(dir, "src/app/planted.ts", '// if (user.role === "ADMIN") {}\n/* className="x" #ff0000 */\nexport const ok = 1;\n');
      assert.equal(r.code, 0, r.out);
    });

    it("accepts a wardstack-allow comment with a reason, and lists it", () => {
      const r = withFile(dir, "src/app/planted.ts", '// wardstack-allow role-check: comparing a label for display, not for access.\nexport const f = (r: string) => r === "ADMIN";\n');
      assert.equal(r.code, 0, r.out);
      assert.match(r.out, /role-check {2}src\/app\/planted\.ts:2 {2}comparing a label/);
    });

    it("rejects a wardstack-allow comment without a reason", () => {
      const r = withFile(dir, "src/app/planted.ts", 'export const f = (r: string) => r === "ADMIN"; // wardstack-allow role-check\n');
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /needs a reason/);
    });

    it("an allow for one rule does not hide another", () => {
      const r = withFile(dir, "src/app/planted.ts", '// wardstack-allow ui-styling: this comment names the wrong rule on purpose.\nexport const f = (r: string) => r === "ADMIN";\n');
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, /role-check/);
    });
  });
}

describe("security check: wrong folder", () => {
  it("refuses to pass when it finds no services or pages", () => {
    const empty = mkdtempSync(join(tmpdir(), "wardstack-sec-empty-"));
    dirs.push(empty);
    const script = join(templatesRoot, "core", "files", "scripts", "check-security.mjs");
    const r = spawnSync(process.execPath, [script, empty], { encoding: "utf8" });
    assert.equal(r.status, 2, `${r.stdout}${r.stderr}`);
  });
});
