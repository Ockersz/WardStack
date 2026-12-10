#!/usr/bin/env node
/**
 * WardStack security check: `npm run check:security` (also runs before `npm test`).
 *
 * Static checks for the rules in AGENTS.md that TypeScript cannot enforce. They
 * exist so that a change by a person or an AI coding agent cannot quietly weaken
 * the app's security model. Plain Node, no dependencies, no network.
 *
 * A finding you have reviewed and accept can be allowed on that line (or on the
 * line above it), with a reason. Allowed findings are listed on every run:
 *
 *   // wardstack-allow <rule>: <why this is safe>
 *
 * Do not weaken or delete a rule to make a change pass. Fix the code instead.
 *
 * Usage: node scripts/check-security.mjs [projectDir]
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";

const root = resolve(process.argv[2] ?? process.cwd());
const CODE = /\.(ts|tsx|mts|cts|js|mjs|cjs|jsx)$/;
const SELF = "scripts/check-security.mjs";

// ---------- files ----------

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    if (name === "node_modules" || name.startsWith(".")) return [];
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : CODE.test(name) ? [full] : [];
  });
}

const isTest = (p) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(p) || p.includes("/testing/") || p.includes("/__tests__/");
const files = [...walk(join(root, "src")), ...walk(join(root, "scripts"))]
  .map((full) => ({ full, path: relative(root, full).split(sep).join("/") }))
  .filter((f) => !isTest(f.path) && !/\.gen\.[jt]s$/.test(f.path) && f.path !== SELF)
  .map((f) => ({ ...f, ...parse(readFileSync(f.full, "utf8")) }));

const under = (...prefixes) => (f) => prefixes.some((p) => f.path === p || f.path.startsWith(p.endsWith("/") ? p : `${p}/`));
const not = (pred) => (f) => !pred(f);
const and = (...preds) => (f) => preds.every((p) => p(f));

/** UI adapter: the only place allowed to style anything. */
const inUi = under("src/ui/");
/** Pages, layouts, server actions/functions and API routes (both frameworks). */
const inPresentation = under("src/app/", "src/routes/", "src/components/", "src/pages/");
/** Pure core: business rules and services, no framework, UI or database. */
const inPureCore = (f) =>
  (/^src\/wardstack\/[^/]+\.ts$/.test(f.path) && f.path !== "src/wardstack/ui-contract.ts") ||
  /^src\/wardstack\/services\/[^/]+\.ts$/.test(f.path) ||
  /^src\/resources\/.+\.ts$/.test(f.path) ||
  f.path === "src/tenancy/scope.ts";
/** Code that must call assertCan first in every method that receives an actor. */
const inServices = (f) =>
  /^src\/wardstack\/services\/[^/]+\.ts$/.test(f.path) ||
  /^src\/server\/authz\/[^/]+\.ts$/.test(f.path) ||
  /^src\/resources\/[^/]+\/service\.ts$/.test(f.path);
const inSrc = under("src/");

/**
 * Splits a file into lines with comments blanked out (line numbers are kept),
 * and collects `wardstack-allow` directives.
 */
function parse(text) {
  const raw = text.split(/\r?\n/);
  const code = [];
  const allows = new Map(); // line index -> Map(rule -> reason)
  let inBlock = false;
  let pending = [];
  raw.forEach((line, i) => {
    let out = "";
    let rest = line;
    while (rest.length) {
      if (inBlock) {
        const end = rest.indexOf("*/");
        if (end === -1) { rest = ""; break; }
        inBlock = false;
        rest = rest.slice(end + 2);
        continue;
      }
      const start = rest.search(/\/\*|(^|\s)\/\//);
      if (start === -1) { out += rest; break; }
      const isLine = !rest.slice(start).startsWith("/*");
      out += rest.slice(0, start);
      if (isLine) break;
      inBlock = true;
      rest = rest.slice(start + 2);
    }
    const directives = [...line.matchAll(/wardstack-allow\s+([a-z-]+)\s*(?::\s*(.*?))?\s*(?:\*\/|$)/g)].map((m) => ({ rule: m[1], reason: (m[2] ?? "").trim(), line: i }));
    const hasCode = out.trim().length > 0;
    const target = hasCode ? [...pending, ...directives] : [];
    if (hasCode) {
      if (target.length) allows.set(i, new Map(target.map((d) => [d.rule, d])));
      pending = [];
    } else {
      pending.push(...directives);
    }
    code.push(out);
  });
  return { raw, code, allows };
}

// ---------- findings ----------

const findings = [];
const allowed = [];

function report(rule, f, lineIndex, message) {
  const directive = f.allows.get(lineIndex)?.get(rule);
  const entry = { rule, path: f.path, line: lineIndex + 1, source: f.raw[lineIndex].trim(), message };
  if (!directive) return findings.push(entry);
  if (directive.reason.length < 10) {
    return findings.push({ ...entry, message: `${message}\n    The wardstack-allow comment needs a reason (at least a short sentence).` });
  }
  allowed.push({ ...entry, reason: directive.reason });
}

/** Reports every code line of the matching files that matches one of the patterns. */
function lineRule(rule, where, patterns, message) {
  for (const f of files.filter(where)) {
    f.code.forEach((line, i) => {
      if (patterns.some((re) => re.test(line))) report(rule, f, i, message);
    });
  }
}

function importSpecifiers(line) {
  return [...line.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']+)["']/g)].map((m) => m[1]);
}

/** Import statements may span lines: join each one onto its first line. */
function imports(f) {
  const out = [];
  f.code.forEach((line, i) => {
    if (!/^\s*(import|export)\b|\bimport\s*\(|\brequire\s*\(/.test(line)) return;
    let text = line;
    let j = i;
    while (/^\s*(import|export)\b/.test(line) && !/["'];?\s*$/.test(text) && j + 1 < f.code.length && j - i < 40) text += ` ${f.code[++j]}`;
    out.push({ i, text, specs: importSpecifiers(text) });
  });
  return out;
}

// 1. Permissions, never role names.
const roles = (() => {
  const config = existsSync(join(root, "permissions.config.ts")) ? readFileSync(join(root, "permissions.config.ts"), "utf8") : "";
  const block = /export const defaultRoles = \{([\s\S]*?)\n\}/.exec(config)?.[1] ?? "";
  const fromConfig = [...block.matchAll(/^ {2}([A-Z][A-Z0-9_]*):\s*\{/gm)].map((m) => m[1]);
  return [...new Set([...fromConfig, "ADMIN", "SUPER_ADMIN", "MANAGER", "STAFF", "OWNER", "SUPERVISOR"])];
})();
{
  const R = `(?:${roles.join("|")})`;
  const Q = `["'\`]`;
  lineRule(
    "role-check",
    () => true,
    [
      new RegExp(`[=!]==?\\s*${Q}${R}${Q}`),
      new RegExp(`${Q}${R}${Q}\\s*[=!]==?`),
      new RegExp(`\\bcase\\s+${Q}${R}${Q}\\s*:`),
      new RegExp(`\\.(?:includes|has|indexOf|some)\\(\\s*${Q}${R}${Q}`),
      /\.role\s*[=!]==?/,
    ],
    'Check a permission, never a role name: can(actor, "resource:action") or assertCan(...). Roles are data, edited in the admin pages.',
  );
}

// 2. Every service method that receives an actor checks a permission first.
for (const f of files.filter(inServices)) {
  const text = f.code.join("\n");
  const lineOf = (index) => text.slice(0, index).split("\n").length - 1;
  // Object methods (`async name(actor: Actor`) and exported async functions. Private
  // helpers declared with `function` are only reachable through a checked method.
  const signature = /^[ \t]*(?:export\s+async\s+function\s+(\w+)|(?:async\s+)?(\w+))\s*\(\s*actor\s*:\s*Actor\b/gm;
  for (const m of text.matchAll(signature)) {
    const name = m[1] ?? m[2];
    if (["if", "for", "while", "switch", "catch", "function", "return"].includes(name)) continue;
    // Find the end of the parameter list, then the body's opening brace at the end of a line.
    let depth = 0;
    let i = text.indexOf("(", m.index);
    for (; i < text.length; i++) {
      if (text[i] === "(") depth++;
      else if (text[i] === ")" && --depth === 0) break;
    }
    const open = text.slice(i).search(/\{[ \t]*\n/);
    if (open === -1) continue;
    const body = text.slice(i + open + 1);
    const first = body.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "";
    const guarded = /^(?:const|let)?[^=]*=?\s*(?:await\s+)?(?:assertCan\s*\(|service\.\w+\s*\(|this\.\w+\s*\()/.test(first) || /^assertCan\s*\(/.test(first);
    if (!guarded) {
      report(
        "service-permission",
        f,
        lineOf(m.index + m[0].search(/\S/)),
        `${name}() receives an actor but does not check a permission first. Make its first statement assertCan(actor, "resource:action") (or a call to another method of this service that does).`,
      );
    }
  }
}

// 3. Pages, actions and routes go through services, never the store or the database.
for (const f of files.filter(inPresentation)) {
  for (const { i, text, specs } of imports(f)) {
    const bad = specs.filter(
      (s) =>
        /^drizzle-(orm|kit)(\/|$)|^(postgres|pg|mysql2|better-sqlite3|libsql|@libsql\/.*|mongodb|mongoose)$/.test(s) ||
        /^@\/server\/db\/.+/.test(s) ||
        /^@\/server\/authz\/(store|store-contract|model)$/.test(s),
    );
    const store = specs.includes("@/server/db") && /\{[^}]*\bstore\b[^}]*\}/.test(text);
    if (bad.length || store) {
      report(
        "data-access",
        f,
        i,
        `Pages, actions and routes must call the services (import from "@/server/services"), never the store or the database directly: ${[...bad, ...(store ? ["store from @/server/db"] : [])].join(", ")}.`,
      );
    }
  }
}

// 4. Pure core stays free of framework, UI and database code.
for (const f of files.filter(inPureCore)) {
  for (const { i, specs } of imports(f)) {
    const bad = specs.filter((s) =>
      /^(react(-dom)?|next|drizzle-(orm|kit)|postgres|pg|mysql2|better-sqlite3|libsql|@libsql\/.+|@tanstack\/.+|@mui\/.+|@emotion\/.+|@?tailwindcss.*|styled-components)(\/|$)|^@\/(ui|server|app|routes)(\/|$)/.test(s),
    );
    if (bad.length) report("core-purity", f, i, `Core business rules must not depend on a framework, UI kit or database: ${bad.join(", ")}. Put that code in an adapter.`);
  }
}

// 5. No styling outside the UI adapter. src/wardstack/theme.ts holds the shared
// color palette that every kit reads, so its color values are expected.
lineRule(
  "ui-styling",
  and(inSrc, not(inUi), (f) => /\.[jt]sx?$/.test(f.path), (f) => f.path !== "src/wardstack/theme.ts"),
  [
    /\bclassName\s*=/,
    /\bstyle\s*=\s*\{/,
    /["'`]#[0-9a-fA-F]{3,8}\b/,
    /from\s*["'](@mui\/|@emotion\/|@radix-ui\/|@chakra-ui\/|@mantine\/|tailwindcss|styled-components)/,
  ],
  "Pages use only @/ui components. Styling, class names and colors belong in src/ui/ (colors come from wardstack.config.ts and the palette in src/wardstack/theme.ts).",
);

// 6. Raw HTML and dynamic code.
lineRule("raw-html", and(inSrc, not(inUi)), [/\bdangerouslySetInnerHTML\b/], "Rendering raw HTML is an XSS risk. Render text through @/ui components instead.");
lineRule("dynamic-code", () => true, [/(^|[^.\w])eval\s*\(/, /\bnew\s+Function\s*\(/], "eval and new Function run arbitrary code. Use plain functions instead.");
lineRule("raw-sql", () => true, [/\bsql\.raw\s*\(/], "sql.raw() skips parameter binding (SQL injection). Use the sql`...` template or the query builder.");

// 7. Session cookie: one name, cleared with its own options.
lineRule(
  "session-cookie",
  (f) => f.path !== "src/wardstack/session.ts",
  [/ws_session/],
  "Never hardcode the session cookie name. Use sessionCookieName() from @/wardstack/session.",
);
lineRule(
  "session-cookie",
  () => true,
  [/\.delete\s*\(\s*sessionCookieName\s*\(/, /\bdeleteCookie\s*\(\s*sessionCookieName/],
  "Deleting the cookie sends no Secure flag, so browsers ignore it for __Host- cookies and the user stays logged in. Set it with clearedSessionCookieOptions() instead.",
);

// 8. Tenant isolation: organization_id comes only from the tenant helpers.
lineRule(
  "tenant-scope",
  (f) => !["src/server/db/tenant.ts", "src/server/db/schema/tenancy.ts"].includes(f.path),
  [/["'`]organization_id["'`]/],
  "Never write organization_id by hand. Spread tenantColumns() in the table and filter with tenantWhere(scope)/tenantValues(scope) from src/server/db/tenant.ts.",
);

// 9. The audit log is append-only.
lineRule(
  "audit-append-only",
  () => true,
  [/\.(update|delete)\s*\(\s*(?:schema\.)?auditLogs\b/, /\b(?:UPDATE|DELETE\s+FROM)\s+["'`]?audit_logs\b/i],
  "Audit entries are never changed or deleted. Only store.audit.record() and store.audit.list() exist.",
);

// ---------- output ----------

const sanity = files.some(inServices) && files.some(inPresentation);
if (!sanity) {
  console.error(`WardStack security check: no services or pages found under ${root}. Run it from the project root.`);
  process.exit(2);
}

if (allowed.length) {
  console.log(`Allowed by a wardstack-allow comment (${allowed.length}), review these:`);
  for (const a of allowed) console.log(`  ${a.rule}  ${a.path}:${a.line}  ${a.reason}`);
  console.log("");
}
if (findings.length) {
  console.error(`WardStack security check: ${findings.length} problem${findings.length === 1 ? "" : "s"}\n`);
  for (const f of findings) {
    console.error(`  ${f.rule}  ${f.path}:${f.line}`);
    console.error(`    ${f.source}`);
    console.error(`    ${f.message}\n`);
  }
  console.error("See AGENTS.md (Security rules). Fix the code; do not weaken the check.");
  process.exit(1);
}
console.log(`WardStack security check passed (${files.length} files, 9 rules).`);
