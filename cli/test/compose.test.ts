import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { after, describe, it } from "node:test";
import { compose, resolveLayers } from "../src/compose.js";
import { findTemplatesRoot, KINDS, listCombos, loadAdapters, type Adapter, type Kind } from "../src/registry.js";
import { cleanup, fixtureTemplates } from "./helpers.js";

const VARS = {
  PROJECT_NAME: "test-app",
  DB_NAME: "test_app",
  BRAND_NAME: "Test Brand",
  LOGO_TEXT: "TB",
  PRIMARY: "#0f766e",
  PRIMARY_FOREGROUND: "#ffffff",
  SIDEBAR_BG: "#051f2a",
  SIDEBAR_FOREGROUND: "#f8fafc",
  STACK_SUMMARY: "test stack",
};

const dirs: string[] = [];
after(() => cleanup(...dirs));

function pick(root: string, selection?: Partial<Record<Kind, string>>): Record<Kind, Adapter> {
  const all = loadAdapters(root);
  return Object.fromEntries(
    KINDS.map((k) => [k, selection?.[k] ? all[k].find((a) => a.id === selection[k])! : all[k][0]!]),
  ) as Record<Kind, Adapter>;
}

function run(templates: Record<string, string | object> = {}) {
  const templatesRoot = fixtureTemplates(templates);
  const targetDir = mkdtempSync(join(tmpdir(), "wardstack-out-"));
  dirs.push(templatesRoot, targetDir);
  const result = compose({ templatesRoot, targetDir, projectName: "test-app", adapters: pick(templatesRoot), vars: VARS, cliVersion: "9.9.9" });
  return { result, targetDir };
}

const read = (dir: string, rel: string) => readFileSync(join(dir, rel), "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const full = join(dir, e);
    if (e === "node_modules") return [];
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("compose(): errors", () => {
  it("fails when two layers write the same file", () => {
    assert.throws(
      () => run({ "ui/kit/files/app.ts": "export {};" }),
      /File collision: app\.ts comes from both framework\/fw and ui\/kit/,
    );
  });

  it("fails on conflicting dependency versions", () => {
    assert.throws(
      () =>
        run({
          "framework/fw/template.json": { kind: "framework", id: "fw", dependencies: { zod: "^3.0.0" } },
          "db/store/template.json": { kind: "db", id: "store", dependencies: { zod: "^4.0.0" } },
        }),
      /dependency conflict for "zod": framework\/fw sets "\^3\.0\.0", db\/store sets "\^4\.0\.0"/,
    );
  });

  it("allows the same dependency with the same version", () => {
    assert.doesNotThrow(() =>
      run({
        "framework/fw/template.json": { kind: "framework", id: "fw", dependencies: { zod: "^4.0.0" } },
        "db/store/template.json": { kind: "db", id: "store", dependencies: { zod: "^4.0.0" } },
      }),
    );
  });

  it("fails on conflicting scripts", () => {
    assert.throws(
      () =>
        run({
          "framework/fw/template.json": { kind: "framework", id: "fw", scripts: { dev: "a" } },
          "ui/kit/template.json": { kind: "ui", id: "kit", scripts: { dev: "b" } },
        }),
      /script conflict for "dev"/,
    );
  });

  it("fails on an unknown %%TOKEN%% in a file", () => {
    assert.throws(() => run({ "db/store/files/x.ts": 'const a = "%%NOT_A_TOKEN%%";' }), /Unknown template token %%NOT_A_TOKEN%% in db\/store\/x\.ts/);
  });

  it("fails on an unknown %%TOKEN%% in an env example", () => {
    assert.throws(
      () => run({ "db/store/template.json": { kind: "db", id: "store", env: [{ key: "URL", example: "%%NOPE%%" }] } }),
      /Unknown template token %%NOPE%%/,
    );
  });

  it("fails when two layers declare the same env var", () => {
    assert.throws(
      () =>
        run({
          "core/template.json": { kind: "core", id: "core", env: [{ key: "DATABASE_URL", example: "a" }] },
          "db/store/template.json": { kind: "db", id: "store", env: [{ key: "DATABASE_URL", example: "b" }] },
        }),
      /Env var DATABASE_URL is declared twice \(second time in db\/store\)/,
    );
  });
});

describe("compose(): output", () => {
  it("copies files, fills tokens and merges manifests", () => {
    const { result, targetDir } = run({
      "core/template.json": {
        kind: "core",
        id: "core",
        dependencies: { zod: "^4.0.0" },
        scripts: { test: "vitest run" },
        env: [
          { key: "JWT_SECRET", example: "change-me", generate: "secret", comment: "Signs tokens" },
          { key: "MODE", example: "dev" },
        ],
        gitignore: ["node_modules/", ".env"],
      },
      "db/store/template.json": {
        kind: "db",
        id: "store",
        dependencies: { "a-driver": "^1.0.0" },
        env: [{ key: "DATABASE_URL", example: "postgres://localhost/%%DB_NAME%%" }],
        gitignore: ["node_modules/", "data/"],
      },
      "auth/model/with/db-store/template.json": { devDependencies: { "pair-only": "^2.0.0" } },
      "auth/model/with/db-store/files/src/server/authz/store.ts": "export const pair = true;",
      "auth/model/with/db-other/files/never.ts": "should not be copied",
      "ui/kit/files/logo.png": "\u0000binary%%NOT_A_TOKEN%%",
    });

    assert.equal(read(targetDir, "README.md"), "# Test Brand");
    assert.equal(read(targetDir, "app.ts"), 'export const name = "test-app";');
    assert.ok(existsSync(join(targetDir, "src/server/authz/store.ts")), "pair folder for the selected db is applied");
    assert.ok(!existsSync(join(targetDir, "never.ts")), "pair folder for an unselected db is skipped");
    assert.equal(read(targetDir, "logo.png"), "\u0000binary%%NOT_A_TOKEN%%", "binary files are copied untouched");
    assert.ok(result.layers.some((l) => l.name === "auth/model+db/store"));

    const pkg = JSON.parse(read(targetDir, "package.json"));
    assert.equal(pkg.name, "test-app");
    assert.equal(pkg.private, true);
    assert.deepEqual(Object.keys(pkg.dependencies), ["a-driver", "zod"], "dependencies are merged and sorted");
    assert.deepEqual(pkg.devDependencies, { "pair-only": "^2.0.0" });
    assert.deepEqual(pkg.scripts, { test: "vitest run" });

    const example = read(targetDir, ".env.example");
    const env = read(targetDir, ".env");
    assert.match(example, /# Signs tokens\nJWT_SECRET=change-me/);
    assert.match(example, /DATABASE_URL=postgres:\/\/localhost\/test_app/);
    const secret = /JWT_SECRET=(.*)/.exec(env)![1]!;
    assert.notEqual(secret, "change-me");
    assert.ok(secret.length >= 32, "generated secret is long enough");
    assert.match(env, /MODE=dev/);

    assert.deepEqual(read(targetDir, ".gitignore").trim().split("\n"), ["node_modules/", ".env", "data/"]);

    const record = JSON.parse(read(targetDir, "wardstack.json"));
    assert.equal(record.version, "9.9.9");
    assert.deepEqual(record.selection, { framework: "fw", ui: "kit", db: "store", auth: "model", tenancy: "one" });
  });

  it("generates a different secret on every run", () => {
    const a = /JWT_SECRET=(.*)/.exec(read(run({ "core/template.json": { kind: "core", id: "core", env: [{ key: "JWT_SECRET", example: "x", generate: "secret" }] } }).targetDir, ".env"))![1];
    const b = /JWT_SECRET=(.*)/.exec(read(run({ "core/template.json": { kind: "core", id: "core", env: [{ key: "JWT_SECRET", example: "x", generate: "secret" }] } }).targetDir, ".env"))![1];
    assert.notEqual(a, b);
  });

  it("orders layers: core, adapters, then pair folders", () => {
    const root = fixtureTemplates({ "ui/kit/with/framework-fw/files/p.mjs": "export {};" });
    dirs.push(root);
    const names = resolveLayers(root, pick(root)).map((l) => l.name);
    assert.deepEqual(names, ["core", "framework/fw", "ui/kit", "db/store", "auth/model", "tenancy/one", "ui/kit+framework/fw"]);
  });
});

describe("compose(): real templates", () => {
  const templatesRoot = findTemplatesRoot();
  it("includes both UI kits, both databases and both auth models in both tenancy modes (stable + beta)", () => {
    const ids = listCombos(loadAdapters(templatesRoot), ["stable", "beta"]).map((c) => Object.values(c).join("-"));
    for (const id of [
      "nextjs-tailwind-postgres-rbac-single",
      "nextjs-tailwind-postgres-rbac-multi",
      "nextjs-mui-postgres-rbac-single",
      "nextjs-mui-postgres-rbac-multi",
      "nextjs-tailwind-sqlite-rbac-single",
      "nextjs-tailwind-sqlite-rbac-multi",
      "nextjs-mui-sqlite-rbac-single",
      "nextjs-mui-sqlite-rbac-multi",
      "nextjs-tailwind-postgres-abac-single",
      "nextjs-tailwind-postgres-abac-multi",
      "nextjs-tailwind-sqlite-abac-single",
      "nextjs-tailwind-sqlite-abac-multi",
      "nextjs-mui-sqlite-abac-multi",
      "nextjs-vanilla-sqlite-rbac-single",
      "nextjs-vanilla-sqlite-rbac-multi",
      "nextjs-vanilla-sqlite-abac-multi",
      "nextjs-vanilla-postgres-rbac-multi",
      "tanstack-tailwind-sqlite-rbac-single",
      "tanstack-tailwind-sqlite-rbac-multi",
      "tanstack-vanilla-sqlite-rbac-multi",
      "tanstack-tailwind-postgres-rbac-multi",
    ]) {
      assert.ok(ids.includes(id), `${id} should be a composable combination`);
    }
  });
  it("offers every framework with every UI kit, database, auth model and tenancy mode (2 x 36 combinations, 48 stable)", () => {
    const combos = listCombos(loadAdapters(templatesRoot), ["stable", "beta"]);
    const ids = new Set(combos.map((c) => Object.values(c).join("-")));
    for (const framework of ["nextjs", "tanstack"])
      for (const ui of ["tailwind", "mui", "vanilla"])
        for (const db of ["postgres", "sqlite"])
          for (const auth of ["rbac", "abac", "rebac"])
            for (const tenancy of ["single", "multi"]) {
              const id = `${framework}-${ui}-${db}-${auth}-${tenancy}`;
              assert.ok(ids.has(id), `${id} should be a composable combination`);
            }
    assert.equal(combos.filter((c) => c.framework === "tanstack").length, 36);
    assert.equal(combos.filter((c) => c.framework === "nextjs").length, 36);
    // ReBAC is beta: the stable list (and the default CLI choices) stay at 48.
    const stable = listCombos(loadAdapters(templatesRoot), ["stable"]);
    assert.equal(stable.length, 48);
    assert.ok(stable.every((c) => c.auth !== "rebac"));
  });
  for (const combo of listCombos(loadAdapters(templatesRoot), ["stable", "beta"])) {
    it(`composes ${Object.values(combo).join("-")} with no collisions and no leftover tokens`, () => {
      const targetDir = mkdtempSync(join(tmpdir(), "wardstack-real-"));
      dirs.push(targetDir);
      const { files } = compose({ templatesRoot, targetDir, projectName: "real-app", adapters: pick(templatesRoot, combo), vars: VARS, cliVersion: "0.0.0" });
      assert.ok(files.length > 50);
      for (const file of walk(targetDir)) {
        const rel = relative(targetDir, file).split(sep).join("/");
        assert.doesNotMatch(readFileSync(file, "utf8"), /%%[A-Z][A-Z0-9_]*%%/, `leftover token in ${rel}`);
      }
      for (const required of ["package.json", ".env", ".env.example", ".gitignore", "wardstack.json", "AGENTS.md", "wardstack.config.ts", "permissions.config.ts"]) {
        assert.ok(existsSync(join(targetDir, required)), required);
      }
      const paths = PATHS[combo.framework];
      assert.ok(paths, `known page paths for framework ${combo.framework}`);
      checkFramework(targetDir, combo.framework, combo.ui);
      checkTenancyArtifacts(targetDir, combo.tenancy, paths);
      checkUiKit(targetDir, combo.ui, combo.framework);
      checkDb(targetDir, combo.db);
      checkAuth(targetDir, combo.auth, paths);
      checkCi(targetDir);
      const security = spawnSync(process.execPath, [join(targetDir, "scripts", "check-security.mjs"), targetDir], { encoding: "utf8" });
      assert.equal(security.status, 0, `npm run check:security fails on the generated project:
${security.stdout}${security.stderr}`);
    });
  }
});

/** Security-critical files that must stay owned by reviewers in every generated project. */
const REQUIRED_CODEOWNERS = [
  "/.github/",
  "/scripts/check-security.mjs",
  "/AGENTS.md",
  "/permissions.config.ts",
  "/src/wardstack/permissions.ts",
  "/src/wardstack/session.ts",
  "/src/wardstack/rate-limit.ts",
  "/src/wardstack/audit.ts",
  "/src/server/guard.ts",
  "/src/tenancy/scope.ts",
];

/** CI runs the security gate with a read-only token; CODEOWNERS protects files that exist. */
function checkCi(targetDir: string) {
  const ci = read(targetDir, ".github/workflows/ci.yml");
  const pkg = JSON.parse(read(targetDir, "package.json")) as { scripts: Record<string, string> };

  // Triggers: every pull request and pushes to main; never pull_request_target.
  assert.match(ci, /^on:\s*\n\s+push:\s*\n\s+branches:\s*\[main\]\s*\n\s+pull_request:\s*$/m, "runs on push to main and on every pull_request");
  assert.doesNotMatch(ci.replace(/#.*$/gm, ""), /pull_request_target/, "no pull_request_target");

  // Least privilege: one top-level permissions block, read-only, and no job may widen it.
  assert.match(ci, /^permissions:\s*\n\s+contents:\s*read\s*$/m, "permissions: contents: read");
  assert.equal(ci.match(/^\s*permissions:/gm)?.length, 1, "no job-level permissions");
  assert.doesNotMatch(ci.replace(/#.*$/gm, ""), /:\s*write\b|write-all/, "no write permission");
  assert.doesNotMatch(ci.replace(/#.*$/gm, ""), /\bsecrets\b/, "needs no secrets");
  assert.match(ci, /persist-credentials:\s*false/);
  assert.match(ci, /node-version:\s*(2[0-9])\b/);
  assert.match(ci, /cache:\s*npm/);

  // The gate, in order, and every npm script it runs exists in this project.
  const runs = [...ci.matchAll(/^\s*run:\s*(.+)$/gm)].map((m) => m[1]!.trim());
  assert.deepEqual(runs, ["npm ci", "npm run check:security", "npm run typecheck", "npm test", "npm run build"]);
  for (const script of ["check:security", "typecheck", "test", "build"]) assert.ok(pkg.scripts[script], `package.json has "${script}"`);

  // CODEOWNERS: the required paths are owned, and every listed path exists (no drift).
  const rules = read(targetDir, ".github/CODEOWNERS")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l) => l.split(/\s+/));
  for (const [path, ...owners] of rules) {
    assert.ok(path!.startsWith("/"), `${path} is anchored at the repository root`);
    assert.ok(owners.length > 0 && owners.every((o) => /^@[\w.-]+(\/[\w.-]+)?$/.test(o)), `${path} has an owner`);
    const rel = path!.replace(/^\//, "").replace(/\/$/, "");
    assert.ok(existsSync(join(targetDir, rel)), `CODEOWNERS lists ${path}, which does not exist in the generated project`);
    if (path!.endsWith("/")) assert.ok(statSync(join(targetDir, rel)).isDirectory(), `${path} is a folder`);
  }
  const listed = rules.map((r) => r[0]);
  for (const required of REQUIRED_CODEOWNERS) assert.ok(listed.includes(required), `CODEOWNERS protects ${required}`);

  // Dependabot keeps both the npm packages and the CI actions current, with a cooldown.
  const dependabot = read(targetDir, ".github/dependabot.yml").replace(/#.*$/gm, "");
  assert.match(dependabot, /^version:\s*2\s*$/m);
  const entries = dependabot.split(/^\s*- package-ecosystem:\s*/m).slice(1);
  const byEcosystem = new Map(entries.map((e) => [e.split(/\s/)[0]!, e]));
  assert.deepEqual([...byEcosystem.keys()].sort(), ["github-actions", "npm"]);
  for (const [ecosystem, entry] of byEcosystem) {
    assert.match(entry, /^\s*directory:\s*\/\s*$/m, `${ecosystem} watches the project root`);
    assert.match(entry, /^\s*interval:\s*(daily|weekly|monthly)\s*$/m, `${ecosystem} has a schedule`);
    assert.match(entry, /^\s*default-days:\s*[1-9]\d*\s*$/m, `${ecosystem} waits before adopting new releases`);
  }
  // The TypeScript major stays pinned while TypeScript 7 is untested.
  const ts = JSON.parse(read(targetDir, "package.json")).devDependencies?.typescript as string;
  assert.match(ts, /^\^5\./);
  assert.match(byEcosystem.get("npm")!, /dependency-name:\s*typescript\s*\n\s*update-types:\s*\["version-update:semver-major"\]/);
}

/** Where each framework adapter puts the pages and endpoints the checks below look for. */
interface FrameworkPaths {
  users: string;
  userEdit: string;
  roles: string;
  policies: string;
  policyActions: string;
  teams: string;
  team: string;
  organizationEndpoint: string;
  switchSymbol: RegExp;
}
const PATHS: Record<string, FrameworkPaths> = {
  nextjs: {
    users: "src/app/(app)/admin/users/page.tsx",
    userEdit: "src/app/(app)/admin/users/[id]/page.tsx",
    roles: "src/app/(app)/admin/roles/page.tsx",
    policies: "src/app/(app)/admin/policies/page.tsx",
    policyActions: "src/app/(app)/admin/policies/actions.ts",
    teams: "src/app/(app)/admin/teams/page.tsx",
    team: "src/app/(app)/admin/teams/[id]/page.tsx",
    organizationEndpoint: "src/app/api/auth/organization/route.ts",
    switchSymbol: /switchOrganizationAction/,
  },
  tanstack: {
    users: "src/routes/_app/admin/users/index.tsx",
    userEdit: "src/routes/_app/admin/users/$id.tsx",
    roles: "src/routes/_app/admin/roles.tsx",
    policies: "src/routes/_app/admin/policies.tsx",
    policyActions: "src/app/admin/policies.functions.ts",
    teams: "src/routes/_app/admin/teams/index.tsx",
    team: "src/routes/_app/admin/teams/$id.tsx",
    organizationEndpoint: "src/routes/api/auth/organization.ts",
    switchSymbol: /switchOrganizationFn/,
  },
};

/** The selected framework brings its own build setup, and nothing of the other framework. */
function checkFramework(targetDir: string, framework: string, ui: string) {
  const pkg = JSON.parse(read(targetDir, "package.json")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string>; scripts?: Record<string, string> };
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const has = (f: string) => existsSync(join(targetDir, f));
  if (framework === "nextjs") {
    assert.ok(deps.next, "next dependency");
    assert.ok(has("next.config.ts") && has("src/proxy.ts"), "Next.js config and proxy");
    assert.deepEqual(Object.keys(deps).filter((d) => d.startsWith("@tanstack/") || d === "vite"), [], "no TanStack or Vite with Next.js");
    assert.ok(!has("vite.config.mts") && !has("src/routes"), "no TanStack files with Next.js");
  } else if (framework === "tanstack") {
    for (const d of ["@tanstack/react-start", "@tanstack/react-router", "vite", "srvx"]) assert.ok(deps[d], `${d} dependency`);
    assert.ok(!deps.next, "no next with TanStack Start");
    for (const f of ["vite.config.mts", "vite.ui.mts", "src/router.tsx", "src/start.ts", "src/server-entry.ts", "src/server/guard.ts", "src/routes/__root.tsx", "scripts/serve.mjs", "scripts/routes.mjs", "scripts/vite.mjs"]) {
      assert.ok(has(f), f);
    }
    assert.ok(!has("next.config.ts") && !has("src/proxy.ts") && !has("postcss.config.mjs"), "no Next.js files with TanStack Start");
    assert.match(pkg.scripts?.pretypecheck ?? "", /routes\.mjs/, "route tree is generated before typecheck");
    if (ui === "tailwind") assert.ok(deps["@tailwindcss/vite"], "Tailwind Vite plugin from the pair folder");
    else assert.ok(!deps["@tailwindcss/vite"], "no Tailwind plugin without Tailwind");
  }
}

/** The selected auth model brings its own schema, store and admin pages, and nothing of the other model. */
function checkAuth(targetDir: string, auth: string, paths: FrameworkPaths) {
  const index = read(targetDir, "src/server/authz/index.ts");
  assert.match(index, /export const authz = /);
  assert.match(index, /export const authzNavItems/);
  for (const f of ["src/server/authz/model.ts", "src/server/authz/store-contract.ts", "src/server/authz/store.ts", "src/server/authz/model.test.ts", paths.users, paths.userEdit]) {
    assert.ok(existsSync(join(targetDir, f)), f);
  }
  const has = (f: string) => existsSync(join(targetDir, f));
  if (auth === "abac") {
    for (const f of ["src/server/authz/evaluator.ts", "src/server/db/schema/abac.ts", paths.policies, paths.policyActions]) assert.ok(has(f), f);
    for (const f of ["src/server/db/schema/rbac.ts", paths.roles]) assert.ok(!has(f), `no ${f} with ABAC`);
    assert.match(index, /\/admin\/policies/);
  } else if (auth === "rebac") {
    for (const f of ["src/server/authz/evaluator.ts", "src/server/db/schema/rebac.ts", paths.teams, paths.team, paths.roles]) assert.ok(has(f), f);
    for (const f of ["src/server/db/schema/rbac.ts", "src/server/db/schema/abac.ts", paths.policies]) assert.ok(!has(f), `no ${f} with ReBAC`);
    assert.match(index, /\/admin\/teams/);
    assert.match(index, /export const roleMatrix = /);
    assert.match(read(targetDir, "src/server/authz/evaluator.ts"), /export function jobAccess/);
  } else if (auth === "rbac") {
    for (const f of ["src/server/db/schema/rbac.ts", paths.roles]) assert.ok(has(f), f);
    for (const f of ["src/server/authz/evaluator.ts", "src/server/db/schema/abac.ts", paths.policies]) assert.ok(!has(f), `no ${f} with RBAC`);
  }
}

/** The selected database adapter is complete; the other leaves no trace. SQLite needs no Docker. */
function checkDb(targetDir: string, db: string) {
  const pkg = JSON.parse(read(targetDir, "package.json")) as { dependencies?: Record<string, string>; scripts?: Record<string, string> };
  const deps = pkg.dependencies ?? {};
  const schema = walk(join(targetDir, "src/server/db/schema")).map((f) => readFileSync(f, "utf8")).join("\n");
  for (const f of ["src/server/db/store.ts", "src/server/db/tenant.ts", "src/server/db/members.ts", "src/server/authz/store.ts", "src/server/db/schema/audit.ts", "drizzle.config.ts"]) {
    assert.ok(existsSync(join(targetDir, f)), f);
  }
  if (db === "sqlite") {
    assert.ok(deps["@libsql/client"], "@libsql/client dependency");
    assert.ok(!deps.postgres, "no postgres driver with SQLite");
    assert.ok(!existsSync(join(targetDir, "docker-compose.yml")), "no docker-compose.yml with SQLite");
    assert.doesNotMatch(pkg.scripts?.setup ?? "", /docker|db:up/, "setup needs no Docker");
    assert.doesNotMatch(schema, /drizzle-orm\/pg-core/, "no Postgres schema");
    assert.match(read(targetDir, ".env.example"), /DATABASE_URL=file:\.\/data\/test_app\.db/);
    const ignore = read(targetDir, ".gitignore");
    for (const entry of ["data/", "*.db", "*.db-wal", "*.db-shm"]) assert.ok(ignore.split(/\r?\n/).includes(entry), `.gitignore has ${entry}`);
  } else if (db === "postgres") {
    assert.ok(deps.postgres, "postgres dependency");
    assert.ok(!deps["@libsql/client"], "no libSQL with Postgres");
    assert.ok(existsSync(join(targetDir, "docker-compose.yml")), "docker-compose.yml");
    assert.doesNotMatch(schema, /drizzle-orm\/sqlite-core/, "no SQLite schema");
  }
}

/** The selected UI kit is complete and proves the contract; the other kit leaves no trace. */
function checkUiKit(targetDir: string, ui: string, framework: string) {
  const index = read(targetDir, "src/ui/index.ts");
  assert.match(index, /satisfies UiKit/);
  assert.ok(existsSync(join(targetDir, "src/ui/styles.css")), "src/ui/styles.css");
  const pkg = JSON.parse(read(targetDir, "package.json")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (ui === "mui") {
    for (const d of ["@mui/material", "@emotion/react", "@emotion/styled", "@emotion/cache"]) assert.ok(deps[d], `${d} dependency`);
    assert.ok(!deps.tailwindcss && !deps["@tailwindcss/vite"], "no Tailwind with MUI");
    // The framework pair provides the Emotion SSR glue (src/ui never imports a framework).
    const cacheProvider = read(targetDir, "src/ui/cache-provider.tsx");
    assert.match(cacheProvider, /export function UiCacheProvider/);
    if (framework === "nextjs") {
      assert.ok(deps["@mui/material-nextjs"], "@mui/material-nextjs dependency");
      assert.match(cacheProvider, /AppRouterCacheProvider/);
    } else {
      assert.ok(!deps["@mui/material-nextjs"], "no Next.js MUI glue outside Next.js");
      assert.match(cacheProvider, /createCache/);
    }
    assert.ok(!existsSync(join(targetDir, "postcss.config.mjs")), "no PostCSS config with MUI");
  } else if (ui === "tailwind") {
    assert.ok(deps.tailwindcss, "tailwindcss dependency");
    assert.ok(!deps["@mui/material"], "no MUI with Tailwind");
  } else if (ui === "vanilla") {
    const styling = Object.keys(deps).filter((d) => /^(@?tailwindcss|@tailwindcss\/|@mui\/|@emotion\/|postcss|styled-components|sass)/.test(d));
    assert.deepEqual(styling, [], "vanilla CSS adds no styling dependency");
    assert.ok(!existsSync(join(targetDir, "postcss.config.mjs")), "no PostCSS config with vanilla CSS");
    assert.ok(!existsSync(join(targetDir, "src/ui/cache-provider.tsx")), "no MUI cache provider with vanilla CSS");
    const css = read(targetDir, "src/ui/styles.css");
    assert.doesNotMatch(css, /@import|@apply|@theme|@tailwind/, "plain CSS only");
    for (const v of ["--ws-primary", "--ws-primary-foreground", "--ws-sidebar-bg", "--ws-sidebar-foreground", "--ws-radius", "--ws-table-cell-y"]) {
      assert.ok(css.includes(`var(${v})`), `styles.css reads var(${v})`);
    }
  }
}

const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** Single-tenant output must contain no trace of organizations; multi-tenant output must have all of them. */
function checkTenancyArtifacts(targetDir: string, tenancy: string, paths: FrameworkPaths) {
  const sources = walk(targetDir)
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => ({ rel: relative(targetDir, f).split(sep).join("/"), text: stripComments(readFileSync(f, "utf8")) }));
  const has = (re: RegExp) => sources.filter((s) => re.test(s.text)).map((s) => s.rel);
  const schema = sources.filter((s) => s.rel.startsWith("src/server/db/schema/")).map((s) => s.text).join("\n");
  const switcher = existsSync(join(targetDir, paths.organizationEndpoint));
  if (tenancy === "single") {
    assert.doesNotMatch(schema, /organizations|organization_id/, "single-tenant schema has no organization tables or columns");
    assert.deepEqual(has(/organization_id|(pg|sqlite)Table\(\s*"organizations/), [], "no organization_id anywhere");
    assert.deepEqual(has(paths.switchSymbol), [], "no organization switcher");
    assert.equal(switcher, false, "no organization switch endpoint");
    assert.match(read(targetDir, "src/tenancy/scope.ts"), /TENANCY: TenancyMode = "single"/);
  } else {
    assert.match(schema, /(pg|sqlite)Table\(\s*"organizations"/);
    assert.match(schema, /(pg|sqlite)Table\(\s*"organization_members"/);
    assert.match(read(targetDir, "src/server/db/tenant.ts"), /(uuid|text)\("organization_id"\)\s*\.notNull\(\)/);
    assert.ok(switcher, "organization switch endpoint");
    assert.ok(has(paths.switchSymbol).length > 0, "organization switcher");
    assert.ok(existsSync(join(targetDir, "src/tenancy/isolation.test.ts")), "isolation tests");
    assert.match(read(targetDir, ".env.example"), /ADMIN_ORGANIZATION=/);
  }
}
