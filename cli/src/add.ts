/**
 * `create-wardstack add resource <name>`: adds a resource to an existing
 * WardStack project. Design: docs/design/resource-generator.md.
 *
 * It writes only NEW files for the resource (refusing to overwrite one), and
 * rewrites the generated barrels from the "resources" list in wardstack.json.
 * It never edits a file a person may have changed.
 */
import * as p from "@clack/prompts";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import pc from "picocolors";
import { renderBarrels, renderResource, resourceParts, type Selection } from "./resource/render.js";
import {
  formatFields,
  labelOf,
  parseFields,
  parseStatuses,
  singularOf,
  validateResourceName,
  type ResourceSpec,
} from "./resource/spec.js";

export const ADD_HELP = `
Usage: create-wardstack add resource <name> [options]

Run it in a project made by create-wardstack. Adds a resource with its table,
store, service (permission checks, visibility, audit), tests, pages and API.

Options:
  --fields <spec>       Fields, e.g. "title:text, amount:money:guarded, dueDate:date?, paid:boolean"
                        Types: text, longtext, number, money, date, boolean
                        ?        optional (empty is stored as null)
                        :guarded needs its own permission, <name>:edit_<field>
  --status <values>     A status select, e.g. "draft,sent,paid" (the first is the initial one)
  --assignee            Records are assigned to a member; adds <name>:view_all
  --singular <word>     Singular of the name (default: derived, e.g. invoices -> invoice)
  --label <text>        Plural label for menus and titles (default: from the name)
  --dry-run             List the files it would write; write nothing
  -y, --yes             No prompts: defaults for anything not given
  -h, --help            Show this help
`;

/** Files every project made by a WardStack version with resource support has. */
const BARRELS = ["src/resources/permissions.ts", "src/resources/audit.ts", "src/resources/visibility.ts", "src/resources/nav.ts"];

interface ProjectRecord {
  selection: Selection;
  resources?: ResourceSpec[];
  [key: string]: unknown;
}

function fail(message: string): never {
  p.cancel(message);
  process.exit(1);
}

function unwrap<T>(value: T): Exclude<T, symbol> {
  if (p.isCancel(value)) fail("Cancelled.");
  return value as Exclude<T, symbol>;
}

export interface AddPlan {
  spec: ResourceSpec;
  /** New files of the resource. */
  created: Map<string, string>;
  /** Regenerated barrels. */
  barrels: Map<string, string>;
  record: ProjectRecord;
}

/** Everything `add` would do, without writing. Throws an Error with a readable message. */
export function planAdd(projectDir: string, templatesRoot: string, spec: ResourceSpec): AddPlan {
  const recordPath = join(projectDir, "wardstack.json");
  if (!existsSync(recordPath)) throw new Error("No wardstack.json here. Run this in the root of a project made by create-wardstack.");
  const record = JSON.parse(readFileSync(recordPath, "utf8")) as ProjectRecord;
  if (!record.selection) throw new Error("wardstack.json has no selection: was it made by create-wardstack?");
  const missingBarrels = BARRELS.filter((b) => !existsSync(join(projectDir, b)));
  if (missingBarrels.length) {
    throw new Error(
      `This project was made by an older create-wardstack and has no resource barrels (${missingBarrels.join(", ")}). ` +
        "Generate a new project with the latest version to use add.",
    );
  }
  resourceParts(templatesRoot, record.selection);

  const existing = record.resources ?? [];
  if (existing.some((r) => r.name === spec.name || r.singular === spec.singular)) {
    throw new Error(`A resource named "${spec.name}" was already added.`);
  }

  const created = renderResource(templatesRoot, record.selection, spec);
  const taken = [...created.keys()].filter((f) => existsSync(join(projectDir, f)));
  if (taken.length) throw new Error(`These files already exist; nothing was written:\n  ${taken.join("\n  ")}`);

  const resources = [...existing, spec];
  return { spec, created, barrels: renderBarrels(resources), record: { ...record, resources } };
}

export function applyAdd(projectDir: string, plan: AddPlan): void {
  for (const [rel, content] of [...plan.created, ...plan.barrels]) {
    const dest = join(projectDir, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, content);
  }
  writeFileSync(join(projectDir, "wardstack.json"), `${JSON.stringify(plan.record, null, 2)}\n`);
}

function gitIsDirty(dir: string): boolean {
  const r = spawnSync("git", ["status", "--porcelain"], { cwd: dir, encoding: "utf8" });
  return r.status === 0 && r.stdout.trim().length > 0;
}

export async function runAdd(argv: string[], templatesRoot: string, version: string): Promise<void> {
  const { values: args, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      fields: { type: "string" },
      status: { type: "string" },
      assignee: { type: "boolean" },
      singular: { type: "string" },
      label: { type: "string" },
      "dry-run": { type: "boolean" },
      yes: { type: "boolean", short: "y" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (args.help) return void console.log(ADD_HELP);

  const [what, nameArg] = positionals;
  if (what !== "resource") fail(`Unknown "add ${what ?? ""}". Did you mean: create-wardstack add resource <name>?`);

  const interactive = !args.yes && process.stdin.isTTY === true;
  p.intro(`${pc.bgCyan(pc.black(" create-wardstack add "))} ${pc.dim(`v${version}`)}`);

  let name = nameArg;
  if (!name) {
    if (!interactive) fail("Name the resource: create-wardstack add resource <name> (e.g. invoices).");
    name = unwrap(await p.text({ message: "Resource name (plural)", placeholder: "invoices", validate: (v) => validateResourceName(v ?? "") }));
  }
  const nameError = validateResourceName(name);
  if (nameError) fail(`Invalid resource name "${name}": ${nameError}`);

  const singular = args.singular ?? singularOf(name);
  const singularError = validateResourceName(singular, true);
  if (singularError) fail(`Invalid singular "${singular}": ${singularError}`);
  if (singular === name) fail(`"${name}" has no distinct singular. Give one with --singular.`);

  let fieldsInput = args.fields;
  if (fieldsInput === undefined) {
    fieldsInput = interactive
      ? unwrap(
          await p.text({
            message: "Fields (name:type, comma separated)",
            placeholder: "title:text, amount:money:guarded, dueDate:date?",
            defaultValue: "title:text",
            validate: (v) => {
              try {
                parseFields(v || "title:text");
              } catch (e) {
                return (e as Error).message;
              }
              return undefined;
            },
          }),
        ) || "title:text"
      : "title:text";
  }

  let statusInput = args.status;
  let assignee = args.assignee ?? false;
  if (interactive && args.status === undefined) {
    statusInput = unwrap(await p.text({ message: "Statuses (comma separated, empty for none)", placeholder: "draft,sent,paid", defaultValue: "" })) || undefined;
  }
  if (interactive && args.assignee === undefined) {
    assignee = unwrap(await p.confirm({ message: "Assign each record to a person?", initialValue: false }));
  }

  let spec: ResourceSpec;
  try {
    spec = {
      name,
      singular,
      label: args.label ?? labelOf(name),
      singularLabel: labelOf(singular),
      fields: parseFields(fieldsInput),
      statuses: statusInput ? parseStatuses(statusInput) : null,
      assignee,
    };
  } catch (e) {
    fail((e as Error).message);
  }

  const projectDir = process.cwd();
  let plan: AddPlan;
  try {
    plan = planAdd(projectDir, templatesRoot, spec);
  } catch (e) {
    fail((e as Error).message);
  }

  const summary = [
    `${pc.bold(spec.label)} (${spec.singular})`,
    `Fields: ${formatFields(spec.fields)}`,
    ...(spec.statuses ? [`Status: ${spec.statuses.join(" → ")}`] : []),
    ...(spec.assignee ? ["Assigned to a member"] : []),
  ].join("\n");
  p.note(summary, "Resource");

  const listing = [
    ...[...plan.created.keys()].map((f) => `${pc.green("+")} ${f}`),
    ...[...plan.barrels.keys()].map((f) => `${pc.yellow("~")} ${f} ${pc.dim("(generated)")}`),
    `${pc.yellow("~")} wardstack.json`,
  ].join("\n");

  if (args["dry-run"]) {
    p.note(listing, "Would write (dry run)");
    p.outro("Nothing was written.");
    return;
  }

  if (gitIsDirty(projectDir)) p.log.warn("You have uncommitted changes. Commit first to review the generated code as one diff.");
  applyAdd(projectDir, plan);
  p.note(listing, "Written");

  const slugs = [`${spec.name}:view`, ...(spec.assignee ? [`${spec.name}:view_all`] : []), `${spec.name}:create`, `${spec.name}:edit`, `${spec.name}:delete`];
  const grantPage = plan.record.selection.auth === "abac" ? "Policies" : "Roles & permissions";
  p.note(
    [
      `npm run db:generate   ${pc.dim(`# migration for the ${spec.name.replace(/-/g, "_")} table`)}`,
      "npm run db:migrate",
      `npm run db:seed       ${pc.dim("# syncs the new permissions")}`,
      "npm test              # runs the generated service tests",
      "",
      `Grant ${slugs.map((s) => pc.cyan(s)).join(", ")}${spec.fields.some((f) => f.guarded) ? " and the guarded fields' slugs" : ""}`,
      `to roles in ${pc.cyan(grantPage)}. Admins already hold them. Then open ${pc.cyan(`/${spec.name}`)}.`,
    ].join("\n"),
    "Next steps",
  );
  p.outro(`${spec.label} added.`);
}
