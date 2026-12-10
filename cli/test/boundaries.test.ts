/**
 * Static architecture checks over templates/. These enforce AGENTS.md rules that
 * TypeScript cannot: core stays framework-free, pages stay style-free, and
 * business logic never checks role names.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join, relative, sep } from "node:path";
import { describe, it } from "node:test";
import { findTemplatesRoot } from "../src/registry.js";

const root = findTemplatesRoot();
const rel = (f: string) => relative(root, f).split(sep).join("/");
const read = (f: string) => readFileSync(f, "utf8");
const SOURCE = new Set([".ts", ".tsx", ".mts", ".mjs", ".js", ".css"]);

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((e) => {
    const full = join(dir, e);
    return statSync(full).isDirectory() ? walk(full) : SOURCE.has(extname(full)) ? [full] : [];
  });
}

/** Line-numbered matches of `re` in `file`, ignoring // and /* comment lines. */
function findings(file: string, re: RegExp): string[] {
  return read(file)
    .split("\n")
    .flatMap((line, i) => {
      const t = line.trim();
      if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*")) return [];
      return new RegExp(re.source, re.flags.replace("g", "")).test(line) ? [`${rel(file)}:${i + 1}: ${t}`] : [];
    });
}

// ---------- 1. Pure core has no framework, UI or DB imports ----------

const FORBIDDEN_IN_CORE = [
  /^react(-dom)?(\/|$)/,
  /^next(\/|$)/,
  /^drizzle-(orm|kit)(\/|$)/,
  /^postgres$/,
  /^(@libsql\/|libsql$|better-sqlite3$|mysql2)/,
  /^(@mui|@emotion|@radix-ui|@tanstack|@headlessui|@chakra-ui|@mantine)\//,
  /^@?tailwindcss/,
  /^styled-components$/,
  /^@\/(ui|server|app)(\/|$)/, // adapter module paths: core must not depend on them
];

export function importSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const patterns = [
    /\bimport\s+(?:type\s+)?[^'"`;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bexport\s+(?:type\s+)?[^'"`;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const re of patterns) for (const m of source.matchAll(re)) specs.push(m[1]!);
  return specs;
}

function pureCoreFiles(): string[] {
  const dir = join(root, "core", "files", "src", "wardstack");
  const top = readdirSync(dir)
    .filter((f) => f.endsWith(".ts") && f !== "ui-contract.ts")
    .map((f) => join(dir, f));
  const services = readdirSync(join(dir, "services"))
    .filter((f) => f.endsWith(".ts"))
    .map((f) => join(dir, "services", f));
  // The tenancy scope contract is pure too (both modes).
  const scopes = existsSync(join(root, "tenancy"))
    ? readdirSync(join(root, "tenancy"))
        .map((id) => join(root, "tenancy", id, "files", "src", "tenancy", "scope.ts"))
        .filter((f) => existsSync(f))
    : [];
  // The resource barrels (spread into permissions, audit, record types and nav) are pure too.
  const resourcesDir = join(root, "core", "files", "src", "resources");
  const barrels = readdirSync(resourcesDir)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => join(resourcesDir, f));
  return [...top, ...services, ...scopes, ...barrels];
}

describe("boundary: pure core", () => {
  it("the import scanner finds every import form (self-test)", () => {
    const src = [
      'import React from "react";',
      'import type { X } from "next/server";',
      'import "drizzle-orm";',
      'export { y } from "@mui/material";',
      'const z = await import("@/ui");',
      "import {\n  a,\n  b,\n} from './multi';",
    ].join("\n");
    assert.deepEqual(importSpecifiers(src).sort(), ["./multi", "@/ui", "@mui/material", "drizzle-orm", "next/server", "react"].sort());
  });

  const files = pureCoreFiles();
  it("scans the expected files", () => {
    const names = files.map((f) => basename(f));
    for (const expected of ["permissions.ts", "session.ts", "contracts.ts", "jobs.ts", "users.ts", "auth.ts"]) {
      assert.ok(names.includes(expected), `${expected} should be scanned`);
    }
    assert.ok(names.includes("scope.ts"), "tenancy scope contracts should be scanned");
    assert.ok(!names.includes("ui-contract.ts"));
  });

  for (const file of files) {
    it(`${rel(file)} imports no framework, UI or DB code`, () => {
      const bad = importSpecifiers(read(file)).filter((s) => FORBIDDEN_IN_CORE.some((re) => re.test(s)));
      assert.deepEqual(bad, [], `${rel(file)} imports ${bad.join(", ")}`);
    });
  }
});

// ---------- 1b. UI adapters are framework-agnostic ----------

describe("boundary: UI adapters import no framework", () => {
  const uiRoot = join(root, "ui");
  const files = existsSync(uiRoot)
    ? readdirSync(uiRoot).flatMap((id) => {
        const dir = join(uiRoot, id, "files");
        return existsSync(dir) ? walk(dir).filter((f) => /\.(ts|tsx)$/.test(f)) : [];
      })
    : [];
  it("scans every UI adapter", () => {
    assert.ok(files.some((f) => rel(f).startsWith("ui/tailwind/")));
    assert.ok(files.some((f) => rel(f).startsWith("ui/mui/")));
    assert.ok(files.some((f) => rel(f).startsWith("ui/vanilla/")));
  });
  for (const file of files) {
    it(`${rel(file)} imports no framework (framework glue belongs in with/framework-*)`, () => {
      const bad = importSpecifiers(read(file)).filter((s) => /^(next|next\/.*|@mui\/material-nextjs.*|@tanstack\/.*|react-router.*)$/.test(s));
      assert.deepEqual(bad, [], `${rel(file)} imports ${bad.join(", ")}`);
    });
  }
});

// ---------- 2. Framework and auth-page code contains no styling ----------

/** Framework pair folders of auth models and tenancy modes (pages and glue, never styling). */
function frameworkPairDirs(kind: string): string[] {
  if (!existsSync(join(root, kind))) return [];
  return readdirSync(join(root, kind)).flatMap((id) => {
    const withDir = join(root, kind, id, "with");
    return existsSync(withDir)
      ? readdirSync(withDir)
          .filter((p) => p.startsWith("framework-"))
          .map((p) => join(withDir, p))
      : [];
  });
}

function styleFreeFiles(): string[] {
  return [join(root, "framework"), ...frameworkPairDirs("auth"), ...frameworkPairDirs("tenancy")].flatMap(walk);
}

describe("boundary: no styling outside the UI adapter", () => {
  const files = styleFreeFiles();
  it("scans framework and auth page files", () => {
    assert.ok(files.some((f) => rel(f).startsWith("framework/")));
    assert.ok(files.some((f) => rel(f).includes("/with/framework-")));
    assert.ok(files.some((f) => rel(f).startsWith("tenancy/") && rel(f).includes("/with/framework-")));
  });

  const rules: [string, RegExp][] = [
    ["className=", /\bclassName\s*=/],
    ["style=", /\bstyle\s*=/],
    ["hardcoded hex color", /#[0-9a-fA-F]{3,8}\b/],
    ["UI library import", /from\s*["'](@mui|@emotion|@radix-ui|@chakra-ui|@mantine|tailwindcss|styled-components)/],
  ];
  for (const [name, re] of rules) {
    it(`no ${name}`, () => {
      const hits = files.flatMap((f) => findings(f, re));
      assert.deepEqual(hits, [], `Move styling into the UI adapter (src/ui/):\n${hits.join("\n")}`);
    });
  }
});

describe("boundary: UI kits take colors from the shared palette", () => {
  // Neutral and status colors live in core (src/wardstack/theme.ts) and reach
  // the kits as --ws-* variables, so every kit can follow a color mode.
  const files = walk(join(root, "ui"));
  it("scans every UI kit", () => {
    for (const kit of ["tailwind", "mui", "vanilla"]) assert.ok(files.some((f) => rel(f).startsWith(`ui/${kit}/`)), kit);
  });

  const TAILWIND_PALETTE =
    /\b(?:bg|text|border|ring|divide|outline|placeholder|accent|fill|stroke|from|via|to|shadow|decoration|caret)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/;
  it("the Tailwind palette pattern catches known violations (self-test)", () => {
    for (const bad of ["bg-white", "text-slate-500", "hover:bg-red-50", "ring-emerald-200", "bg-white/10", "divide-slate-100"])
      assert.ok(TAILWIND_PALETTE.test(bad), bad);
    for (const ok of ["bg-surface", "text-fg-muted", "bg-tone-success", "bg-sidebar-foreground/10", "text-primary-foreground", "border-line-strong"])
      assert.ok(!TAILWIND_PALETTE.test(ok), ok);
  });

  const rules: [string, RegExp, (f: string) => boolean][] = [
    ["hardcoded hex color", /#[0-9a-fA-F]{3,8}\b/, () => true],
    ["rgb() or hsl() color", /\b(?:rgba?|hsla?)\(/, () => true],
    ["Tailwind palette class", TAILWIND_PALETTE, (f) => rel(f).startsWith("ui/tailwind/")],
  ];
  for (const [name, re, applies] of rules) {
    it(`no ${name}`, () => {
      const hits = files.filter(applies).flatMap((f) => findings(f, re));
      assert.deepEqual(hits, [], `Use the --ws-* palette from src/wardstack/theme.ts:\n${hits.join("\n")}`);
    });
  }
});

// ---------- 3. No hardcoded role-name checks ----------

function roleNames(): string[] {
  const config = read(join(root, "core", "files", "permissions.config.ts"));
  const block = /export const defaultRoles = \{([\s\S]*?)\n\}/.exec(config)?.[1] ?? "";
  const fromConfig = [...block.matchAll(/^ {2}([A-Z][A-Z0-9_]*):\s*\{/gm)].map((m) => m[1]!);
  return [...new Set([...fromConfig, "ADMIN", "SUPER_ADMIN", "MANAGER", "STAFF", "OWNER", "SUPERVISOR"])];
}

describe("boundary: permissions, never role names", () => {
  const roles = roleNames();
  it("reads role names from permissions.config.ts", () => {
    for (const r of ["ADMIN", "MANAGER", "STAFF"]) assert.ok(roles.includes(r));
  });

  const R = `(?:${roles.join("|")})`;
  const Q = `["'\`]`;
  const patterns = [
    new RegExp(`[=!]==?\\s*${Q}${R}${Q}`), // x === "ADMIN"
    new RegExp(`${Q}${R}${Q}\\s*[=!]==?`), // "ADMIN" === x
    new RegExp(`\\bcase\\s+${Q}${R}${Q}\\s*:`), // case "ADMIN":
    new RegExp(`\\.(?:includes|has)\\(\\s*${Q}${R}${Q}\\s*\\)`), // roles.includes("ADMIN")
    /\.role\s*[=!]==?/, // user.role === ...
  ];

  it("the role-check patterns catch known violations (self-test)", () => {
    const bad = ['if (user.role === "MANAGER") {', "x !== 'ADMIN'", 'case "STAFF":', 'roles.includes("ADMIN")', '"OWNER" == r'];
    for (const line of bad) assert.ok(patterns.some((p) => p.test(line)), line);
    for (const ok of ['permissions: "*"', 'can(actor, "jobs:view")', 'role: "ADMIN",', 'setUserRoles(id, ["ADMIN"])']) {
      assert.ok(!patterns.some((p) => p.test(ok)), ok);
    }
  });

  it("no template business logic compares against a role name", () => {
    const files = walk(root).filter((f) => {
      const r = rel(f);
      return !/\.test\.tsx?$/.test(r) && !r.includes("/testing/") && !r.endsWith("permissions.config.ts");
    });
    const hits = files.flatMap((f) => patterns.flatMap((p) => findings(f, p)));
    assert.deepEqual([...new Set(hits)], [], `Check a resource:action permission instead:\n${[...new Set(hits)].join("\n")}`);
  });
});
