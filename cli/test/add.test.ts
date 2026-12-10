/**
 * `create-wardstack add resource`: the field spec, the templates, the
 * generated barrels and the safety checks of planAdd. The generated code
 * itself is typechecked and tested in real projects by
 * `npm run test:fast -- --with-resource` (scripts/test-combos.mjs).
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { applyAdd, planAdd } from "../src/add.js";
import { compose } from "../src/compose.js";
import { findTemplatesRoot, KINDS, loadAdapters, type Adapter, type Kind } from "../src/registry.js";
import { renderBarrels, renderResource, renderTemplate, resourceParts } from "../src/resource/render.js";
import {
  fieldLabel,
  formatFields,
  labelOf,
  parseFields,
  parseStatuses,
  singularOf,
  snake,
  validateResourceName,
  type ResourceSpec,
} from "../src/resource/spec.js";
import { cleanup } from "./helpers.js";

const templatesRoot = findTemplatesRoot();
const dirs: string[] = [];
after(() => cleanup(...dirs));

const VARS = {
  PROJECT_NAME: "add-app",
  DB_NAME: "add_app",
  BRAND_NAME: "Add App",
  LOGO_TEXT: "AA",
  PRIMARY: "#0f766e",
  PRIMARY_FOREGROUND: "#ffffff",
  SIDEBAR_BG: "#051f2a",
  SIDEBAR_FOREGROUND: "#f8fafc",
  STACK_SUMMARY: "test stack",
};

function generate(selection: Record<Kind, string>): string {
  const all = loadAdapters(templatesRoot);
  const adapters = Object.fromEntries(KINDS.map((k) => [k, all[k].find((a) => a.id === selection[k])!])) as Record<Kind, Adapter>;
  const targetDir = mkdtempSync(join(tmpdir(), "wardstack-add-"));
  dirs.push(targetDir);
  compose({ templatesRoot, targetDir, projectName: "add-app", adapters, vars: VARS, cliVersion: "0.0.0" });
  return targetDir;
}

const NEXT_SQLITE = { framework: "nextjs", ui: "tailwind", db: "sqlite", auth: "rbac", tenancy: "single" } as const;
const TANSTACK_PG = { framework: "tanstack", ui: "mui", db: "postgres", auth: "rebac", tenancy: "multi" } as const;

function spec(name: string, fields: string, extra: Partial<ResourceSpec> = {}): ResourceSpec {
  const singular = extra.singular ?? singularOf(name);
  return {
    name,
    singular,
    label: labelOf(name),
    singularLabel: labelOf(singular),
    fields: parseFields(fields),
    statuses: null,
    assignee: false,
    ...extra,
  };
}

const INVOICES = spec("invoices", "title:text, amount:money:guarded, quantity:number?, dueDate:date?, paid:boolean, details:longtext?", {
  statuses: ["draft", "sent", "paid"],
  assignee: true,
});
const NOTES = spec("notes", "subject:text, body:longtext?");

const read = (dir: string, rel: string) => readFileSync(join(dir, rel), "utf8");

describe("resource names", () => {
  it("accepts kebab-case plurals and refuses the app's own names", () => {
    assert.equal(validateResourceName("invoices"), undefined);
    assert.equal(validateResourceName("work-orders"), undefined);
    for (const bad of ["Invoices", "1st", "work_orders", "work--orders", "-x", ""]) assert.ok(validateResourceName(bad), bad);
    for (const taken of ["jobs", "users", "roles", "audit", "api", "admin", "teams", "organizations"]) {
      assert.match(validateResourceName(taken) ?? "", /already used/, taken);
    }
    assert.match(validateResourceName("a".repeat(41)) ?? "", /40/);
  });

  it("refuses the frameworks' own folder names for the plural, not for the singular", () => {
    for (const taken of ["navigation", "head", "nav", "index", "layout", "page"]) {
      assert.match(validateResourceName(taken) ?? "", /already used/, taken);
    }
    assert.equal(validateResourceName("pages"), undefined);
    assert.equal(validateResourceName("page", true), undefined);
    assert.match(validateResourceName("job", true) ?? "", /already used/);
  });

  it("derives singulars and labels", () => {
    assert.equal(singularOf("invoices"), "invoice");
    assert.equal(singularOf("categories"), "category");
    assert.equal(singularOf("boxes"), "box");
    assert.equal(singularOf("addresses"), "address");
    assert.equal(singularOf("work-orders"), "work-order");
    assert.equal(singularOf("staff"), "staff");
    assert.equal(labelOf("work-orders"), "Work orders");
    assert.equal(fieldLabel("dueDate"), "Due date");
    assert.equal(snake("dueDate"), "due_date");
  });
});

describe("--fields", () => {
  it("parses types, ? and :guarded", () => {
    const fields = parseFields(" title:text , amount:money:guarded, dueDate:date?, paid:boolean ");
    assert.deepEqual(fields, [
      { name: "title", type: "text", optional: false, guarded: false },
      { name: "amount", type: "money", optional: true, guarded: true },
      { name: "dueDate", type: "date", optional: true, guarded: false },
      { name: "paid", type: "boolean", optional: false, guarded: false },
    ]);
  });

  it("round-trips through formatFields", () => {
    const text = "title:text, amount:money:guarded, dueDate:date?, paid:boolean";
    assert.equal(formatFields(parseFields(text)), text);
  });

  it("booleans are never optional (they default to false)", () => {
    assert.equal(parseFields("title:text, paid:boolean?")[1]!.optional, false);
  });

  it("rejects bad input with a readable message", () => {
    const cases: [string, RegExp][] = [
      ["", /at least one field/],
      ["Title:text", /camelCase/],
      ["due_date:date", /camelCase/],
      ["title:string", /unknown type "string"/],
      ["title:text:secret", /unknown modifier "secret"/],
      ["title:text, title:longtext", /listed twice/],
      ["status:text", /reserved/],
      ["assigneeId:text", /reserved/],
      ["organizationId:text", /reserved/],
      ["amount:money:guarded", /must not be guarded/],
      [Array.from({ length: 31 }, (_, i) => `f${i}:text`).join(","), /at most 30/],
    ];
    for (const [input, message] of cases) assert.throws(() => parseFields(input), message, input);
  });
});

describe("--status", () => {
  it("parses at least two distinct values", () => {
    assert.deepEqual(parseStatuses("draft, sent,paid"), ["draft", "sent", "paid"]);
    assert.throws(() => parseStatuses("draft"), /at least two/);
    assert.throws(() => parseStatuses("draft,draft"), /twice/);
    assert.throws(() => parseStatuses("Draft,Sent"), /lower-case/);
    assert.throws(() => parseStatuses("in progress,done"), /lower-case/);
  });
});

describe("renderTemplate()", () => {
  it("fills tokens and keeps or drops %%IF%% blocks, removing marker lines", () => {
    const text = ["a %%X%%", "// %%IF ON%%", "on", "// %%END%%", "// %%IF !ON%%", "off", "// %%END%%", "z"].join("\n");
    assert.equal(renderTemplate(text, { X: "1" }, { ON: true }, "t"), "a 1\non\nz");
    assert.equal(renderTemplate(text, { X: "1" }, { ON: false }, "t"), "a 1\noff\nz");
  });

  it("fails on an unknown token or flag and on unbalanced blocks", () => {
    assert.throws(() => renderTemplate("%%NOPE%%", {}, {}, "t"), /NOPE/);
    assert.throws(() => renderTemplate("%%IF NOPE%%\n%%END%%", {}, {}, "t"), /Unknown template flag NOPE/);
    assert.throws(() => renderTemplate("%%END%%", {}, {}, "t"), /Unbalanced/);
  });
});

describe("renderBarrels()", () => {
  it("with no resources, is exactly the empty barrels a new project starts with", () => {
    const barrels = renderBarrels([]);
    assert.deepEqual([...barrels.keys()].sort(), ["src/resources/audit.ts", "src/resources/nav.ts", "src/resources/permissions.ts", "src/resources/visibility.ts"]);
    for (const [path, content] of barrels) assert.equal(content, read(join(templatesRoot, "core", "files"), path), path);
  });

  it("with resources, spreads each one's registry and adds the server barrels", () => {
    const barrels = renderBarrels([INVOICES, NOTES]);
    assert.match(barrels.get("src/resources/permissions.ts")!, /\.\.\.invoicePermissions,\n {2}\.\.\.notePermissions,/);
    assert.match(barrels.get("src/resources/visibility.ts")!, /\[invoiceRecordType, noteRecordType\]/);
    assert.match(barrels.get("src/resources/nav.ts")!, /\[invoiceNavItem, noteNavItem\]/);
    assert.match(barrels.get("src/resources/audit.ts")!, /import \{ noteAuditActions, noteAuditResourceTypes \} from "\.\/notes\/registry";/);
    assert.match(barrels.get("src/server/db/resources/index.ts")!, /export \{ invoicesStore \} from "\.\/invoices";/);
    assert.ok(barrels.has("src/server/resources.ts"));
  });
});

describe("renderResource()", () => {
  it("writes the service, its tests, the schema, the store, the pages and the API", () => {
    const files = renderResource(templatesRoot, NEXT_SQLITE, INVOICES);
    for (const f of [
      "src/resources/invoices/registry.ts",
      "src/resources/invoices/definition.ts",
      "src/resources/invoices/service.ts",
      "src/resources/invoices/service.test.ts",
      "src/server/db/schema/invoices.ts",
      "src/server/db/resources/invoices.ts",
      "src/app/(app)/invoices/page.tsx",
      "src/app/(app)/invoices/[id]/page.tsx",
      "src/app/api/invoices/route.ts",
      "src/app/api/invoices/[id]/route.ts",
    ]) {
      assert.ok(files.has(f), f);
    }
    for (const [path, content] of files) {
      assert.doesNotMatch(content, /%%|__RES__/, path);
      assert.ok(!content.includes(String.fromCharCode(13)), path + " has CRLF line endings");
      assert.doesNotMatch(path, /__RES__/);
    }
    const registry = files.get("src/resources/invoices/registry.ts")!;
    assert.match(registry, /"invoices:edit_amount"/);
    assert.match(registry, /"invoices:view_all"/);
    assert.match(registry, /"invoice:delete"/);
  });

  it("a resource without status, assignee or guarded field has none of their code", () => {
    const files = renderResource(templatesRoot, NEXT_SQLITE, NOTES);
    const all = [...files.values()].join("\n");
    assert.doesNotMatch(all, /view_all|assignee_id|assignableUsers|edit_/);
    assert.doesNotMatch(files.get("src/resources/notes/definition.ts")!, /status/i);
  });

  it("writes TanStack Start routes, server functions and API routes", () => {
    const files = renderResource(templatesRoot, TANSTACK_PG, INVOICES);
    for (const f of [
      "src/app/invoices/invoices.functions.ts",
      "src/app/invoices/form.tsx",
      "src/routes/_app/invoices/index.tsx",
      "src/routes/_app/invoices/new.tsx",
      "src/routes/_app/invoices/$id.tsx",
      "src/routes/api/invoices/index.ts",
      "src/routes/api/invoices/$id.ts",
      "src/server/db/schema/invoices.ts",
      "src/resources/invoices/service.ts",
    ]) {
      assert.ok(files.has(f), f);
    }
    assert.ok(![...files.keys()].some((f) => f.startsWith("src/app/(app)/") || f.startsWith("src/app/api/")), "no Next.js files");
    assert.match(files.get("src/routes/_app/invoices/$id.tsx")!, /createFileRoute\("\/_app\/invoices\/\$id"\)/);
    assert.match(files.get("src/routes/api/invoices/index.ts")!, /createFileRoute\("\/api\/invoices\/"\)/);
    for (const [path, content] of files) assert.doesNotMatch(content, /%%|__RES__/, path);
  });

  it("names the parts a stack lacks", () => {
    assert.throws(() => resourceParts(templatesRoot, { ...NEXT_SQLITE, framework: "nope" }), /does not support framework nope/);
    assert.throws(() => resourceParts(templatesRoot, { ...NEXT_SQLITE, db: "nope" }), /does not support db nope/);
  });

  it("every stable framework has resource templates", () => {
    for (const fw of loadAdapters(templatesRoot).framework.filter((a) => a.status === "stable")) {
      assert.ok(existsSync(join(templatesRoot, "resource", "framework", fw.id)), fw.id);
    }
  });

  it("every stable database has resource templates", () => {
    for (const db of loadAdapters(templatesRoot).db.filter((a) => a.status === "stable")) {
      assert.ok(existsSync(join(templatesRoot, "resource", "db", db.id)), db.id);
    }
  });
});

describe("planAdd() / applyAdd()", () => {
  let project: string;
  before(() => {
    project = generate(NEXT_SQLITE);
  });

  it("refuses a folder that is not a WardStack project", () => {
    const empty = mkdtempSync(join(tmpdir(), "wardstack-add-empty-"));
    dirs.push(empty);
    assert.throws(() => planAdd(empty, templatesRoot, NOTES), /No wardstack\.json here/);
  });

  it("refuses a project made before resource support", () => {
    const old = generate(NEXT_SQLITE);
    rmSync(join(old, "src", "resources", "nav.ts"));
    assert.throws(() => planAdd(old, templatesRoot, NOTES), /older create-wardstack.*src\/resources\/nav\.ts/s);
  });

  it("refuses an unsupported stack", () => {
    const other = generate({ ...NEXT_SQLITE });
    const recordPath = join(other, "wardstack.json");
    const record = JSON.parse(readFileSync(recordPath, "utf8"));
    writeFileSync(recordPath, JSON.stringify({ ...record, selection: { ...record.selection, framework: "nope" } }));
    assert.throws(() => planAdd(other, templatesRoot, NOTES), /does not support framework nope/);
  });

  it("plans without writing anything", () => {
    const before = read(project, "wardstack.json");
    const plan = planAdd(project, templatesRoot, NOTES);
    assert.ok(plan.created.size > 5);
    assert.equal(read(project, "wardstack.json"), before);
    assert.ok(!existsSync(join(project, "src", "resources", "notes")));
  });

  it("writes the files, the barrels and the resources list", () => {
    applyAdd(project, planAdd(project, templatesRoot, INVOICES));
    applyAdd(project, planAdd(project, templatesRoot, NOTES));
    const record = JSON.parse(read(project, "wardstack.json"));
    assert.deepEqual(
      record.resources.map((r: ResourceSpec) => r.name),
      ["invoices", "notes"],
    );
    assert.equal(record.selection.framework, "nextjs");
    assert.ok(existsSync(join(project, "src", "resources", "invoices", "service.ts")));
    assert.match(read(project, "src/resources/permissions.ts"), /invoicePermissions[\s\S]*notePermissions/);
    assert.match(read(project, "src/server/resources.ts"), /notesService/);
  });

  it("refuses a resource that was already added", () => {
    assert.throws(() => planAdd(project, templatesRoot, NOTES), /already added/);
    assert.throws(() => planAdd(project, templatesRoot, spec("notess", "subject:text", { singular: "note" })), /already added/);
  });

  it("never overwrites an existing file", () => {
    const mine = join(project, "src", "app", "(app)", "tasks", "page.tsx");
    mkdirSync(dirname(mine), { recursive: true });
    writeFileSync(mine, "// mine\n");
    assert.throws(() => planAdd(project, templatesRoot, spec("tasks", "title:text")), /already exist[\s\S]*src\/app\/\(app\)\/tasks\/page\.tsx/);
    assert.equal(readFileSync(mine, "utf8"), "// mine\n");
    assert.ok(!existsSync(join(project, "src", "resources", "tasks")));
  });

  it("adds to a TanStack Start project, which still passes its security check", () => {
    const tan = generate(TANSTACK_PG);
    applyAdd(tan, planAdd(tan, templatesRoot, INVOICES));
    assert.ok(existsSync(join(tan, "src", "routes", "_app", "invoices", "$id.tsx")));
    const r = spawnSync(process.execPath, [join(tan, "scripts", "check-security.mjs"), tan], { encoding: "utf8" });
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    assert.doesNotMatch(r.stdout, /^\s+\S+\s+src\/(resources|server\/db|server\/resources|app\/invoices|routes\/(_app|api)\/invoices)/m);
  });

  it("the project still passes its security check", () => {
    const r = spawnSync(process.execPath, [join(project, "scripts", "check-security.mjs"), project], { encoding: "utf8" });
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    // The core's reviewed exceptions only: nothing generated needs a wardstack-allow comment.
    assert.doesNotMatch(r.stdout, /^\s+\S+\s+src\/(resources|server\/db|server\/resources|app\/api\/(invoices|notes)|app\/\(app\)\/(invoices|notes))/m);
  });
});

describe("add resource (CLI, non-interactive)", () => {
  const entry = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "index.ts");
  const tsxLoader = import.meta.resolve("tsx");
  const cli = (cwd: string, ...args: string[]) => {
    const res = spawnSync(process.execPath, ["--import", tsxLoader, entry, "add", ...args], {
      cwd,
      input: "",
      encoding: "utf8",
      timeout: 60_000,
      env: { ...process.env, NO_COLOR: "1", CI: "1" },
    });
    return { status: res.status, out: `${res.stdout}${res.stderr}` };
  };

  it("--dry-run lists the files and writes nothing", () => {
    const project = generate(NEXT_SQLITE);
    const before = read(project, "wardstack.json");
    const { status, out } = cli(project, "resource", "invoices", "--fields", "title:text,amount:money:guarded", "--status", "draft,sent", "--dry-run", "-y");
    assert.equal(status, 0, out);
    assert.match(out, /src\/resources\/invoices\/service\.ts/);
    assert.match(out, /Nothing was written/);
    assert.equal(read(project, "wardstack.json"), before);
    assert.ok(!existsSync(join(project, "src", "resources", "invoices")));
  });

  it("adds a resource with flags only", () => {
    const project = generate(NEXT_SQLITE);
    const { status, out } = cli(project, "resource", "work-orders", "--fields", "title:text", "--assignee", "-y");
    assert.equal(status, 0, out);
    assert.match(out, /work-orders:view_all/);
    assert.ok(existsSync(join(project, "src", "resources", "work-orders", "service.ts")));
    assert.match(read(project, "src/resources/nav.ts"), /workOrderNavItem/);
  });

  it("fails clearly on bad input, without prompting", () => {
    const project = generate(NEXT_SQLITE);
    const cases: [string[], RegExp][] = [
      [["resource", "-y"], /Name the resource/],
      [["resource", "users", "-y"], /already used by the app/],
      [["resource", "staff", "-y"], /no distinct singular/],
      [["resource", "invoices", "--fields", "title:string", "-y"], /unknown type/],
      [["resource", "invoices", "--status", "draft", "-y"], /at least two/],
      [["thing", "x"], /add resource <name>/],
    ];
    for (const [args, message] of cases) {
      const { status, out } = cli(project, ...args);
      assert.notEqual(status, 0, args.join(" "));
      assert.match(out, message, args.join(" "));
    }
    const empty = mkdtempSync(join(tmpdir(), "wardstack-add-none-"));
    dirs.push(empty);
    assert.match(cli(empty, "resource", "invoices", "-y").out, /No wardstack\.json here/);
  });
});
