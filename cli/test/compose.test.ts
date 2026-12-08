import assert from "node:assert/strict";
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
    ]) {
      assert.ok(ids.includes(id), `${id} should be a composable combination`);
    }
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
      checkTenancyArtifacts(targetDir, combo.tenancy);
      checkUiKit(targetDir, combo.ui);
      checkDb(targetDir, combo.db);
      checkAuth(targetDir, combo.auth);
    });
  }
});

/** The selected auth model brings its own schema, store and admin pages, and nothing of the other model. */
function checkAuth(targetDir: string, auth: string) {
  const index = read(targetDir, "src/server/authz/index.ts");
  assert.match(index, /export const authz = /);
  assert.match(index, /export const authzNavItems/);
  for (const f of ["src/server/authz/model.ts", "src/server/authz/store-contract.ts", "src/server/authz/store.ts", "src/server/authz/model.test.ts", "src/app/(app)/admin/users/page.tsx", "src/app/(app)/admin/users/[id]/page.tsx"]) {
    assert.ok(existsSync(join(targetDir, f)), f);
  }
  const has = (f: string) => existsSync(join(targetDir, f));
  if (auth === "abac") {
    for (const f of ["src/server/authz/evaluator.ts", "src/server/db/schema/abac.ts", "src/app/(app)/admin/policies/page.tsx", "src/app/(app)/admin/policies/actions.ts"]) assert.ok(has(f), f);
    for (const f of ["src/server/db/schema/rbac.ts", "src/app/(app)/admin/roles/page.tsx"]) assert.ok(!has(f), `no ${f} with ABAC`);
    assert.match(index, /\/admin\/policies/);
  } else if (auth === "rbac") {
    for (const f of ["src/server/db/schema/rbac.ts", "src/app/(app)/admin/roles/page.tsx"]) assert.ok(has(f), f);
    for (const f of ["src/server/authz/evaluator.ts", "src/server/db/schema/abac.ts", "src/app/(app)/admin/policies/page.tsx"]) assert.ok(!has(f), `no ${f} with RBAC`);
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
function checkUiKit(targetDir: string, ui: string) {
  const index = read(targetDir, "src/ui/index.ts");
  assert.match(index, /satisfies UiKit/);
  assert.ok(existsSync(join(targetDir, "src/ui/styles.css")), "src/ui/styles.css");
  const pkg = JSON.parse(read(targetDir, "package.json")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (ui === "mui") {
    for (const d of ["@mui/material", "@emotion/react", "@emotion/styled", "@mui/material-nextjs", "@emotion/cache"]) assert.ok(deps[d], `${d} dependency`);
    assert.ok(!deps.tailwindcss, "no tailwindcss with MUI");
    assert.ok(existsSync(join(targetDir, "src/ui/cache-provider.tsx")), "Next.js cache provider from the pair folder");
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
function checkTenancyArtifacts(targetDir: string, tenancy: string) {
  const sources = walk(targetDir)
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => ({ rel: relative(targetDir, f).split(sep).join("/"), text: stripComments(readFileSync(f, "utf8")) }));
  const has = (re: RegExp) => sources.filter((s) => re.test(s.text)).map((s) => s.rel);
  const schema = sources.filter((s) => s.rel.startsWith("src/server/db/schema/")).map((s) => s.text).join("\n");
  const switcher = existsSync(join(targetDir, "src/app/api/auth/organization/route.ts"));
  if (tenancy === "single") {
    assert.doesNotMatch(schema, /organizations|organization_id/, "single-tenant schema has no organization tables or columns");
    assert.deepEqual(has(/organization_id|(pg|sqlite)Table\(\s*"organizations/), [], "no organization_id anywhere");
    assert.deepEqual(has(/switchOrganizationAction/), [], "no organization switcher");
    assert.equal(switcher, false, "no organization switch endpoint");
    assert.match(read(targetDir, "src/tenancy/scope.ts"), /TENANCY: TenancyMode = "single"/);
  } else {
    assert.match(schema, /(pg|sqlite)Table\(\s*"organizations"/);
    assert.match(schema, /(pg|sqlite)Table\(\s*"organization_members"/);
    assert.match(read(targetDir, "src/server/db/tenant.ts"), /(uuid|text)\("organization_id"\)\s*\.notNull\(\)/);
    assert.ok(switcher, "organization switch endpoint");
    assert.ok(existsSync(join(targetDir, "src/tenancy/isolation.test.ts")), "isolation tests");
    assert.match(read(targetDir, ".env.example"), /ADMIN_ORGANIZATION=/);
  }
}
