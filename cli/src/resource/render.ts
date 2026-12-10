/**
 * Renders a resource from templates/resource/ for one project, and rebuilds
 * the generated barrels from the project's list of resources.
 *
 * Templates use `%%TOKEN%%` (an unknown token fails) and line markers:
 * a line containing `%%IF FLAG%%` or `%%IF !FLAG%%` starts a block, `%%END%%`
 * ends it; marker lines are always removed.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { camel, fieldLabel, pascal, snake, titleField, type FieldSpec, type FieldType, type ResourceSpec } from "./spec.js";

export interface Selection {
  framework: string;
  ui: string;
  db: string;
  auth: string;
  tenancy: string;
}

const TOKEN = /%%([A-Z_]+)%%/g;
const IF = /%%IF (!?)([A-Z_]+)%%/;
const END = /%%END%%/;

export function renderTemplate(text: string, tokens: Record<string, string>, flags: Record<string, boolean>, file: string): string {
  const out: string[] = [];
  const stack: boolean[] = [];
  for (const line of text.split("\n")) {
    const open = IF.exec(line);
    if (open) {
      const [, not, flag] = open;
      if (!(flag! in flags)) throw new Error(`Unknown template flag ${flag} in ${file}`);
      stack.push(not ? !flags[flag!] : flags[flag!]!);
      continue;
    }
    if (END.test(line)) {
      if (!stack.length) throw new Error(`Unbalanced %%END%% in ${file}`);
      stack.pop();
      continue;
    }
    if (stack.every(Boolean)) out.push(line);
  }
  if (stack.length) throw new Error(`Missing %%END%% in ${file}`);
  return out.join("\n").replace(TOKEN, (_m, key: string) => {
    if (!(key in tokens)) throw new Error(`Unknown template token %%${key}%% in ${file}`);
    return tokens[key]!;
  });
}

// ---------- per-field code ----------

const TS_TYPE: Record<FieldType, string> = {
  text: "string",
  longtext: "string",
  number: "number",
  money: "number",
  date: "Date",
  boolean: "boolean",
};

const SCHEMA: Record<FieldType, [required: string, optional: string]> = {
  text: ["text", "optionalText"],
  longtext: ["longtext", "optionalLongtext"],
  number: ["number", "optionalNumber"],
  money: ["money", "optionalMoney"],
  date: ["date", "optionalDate"],
  boolean: ["boolean", "boolean"],
};

/** A sample valid value (as the service receives it), and how the record holds it. */
const SAMPLE: Record<FieldType, [input: string, stored: string]> = {
  text: ['"Sample"', '"Sample"'],
  longtext: ['"Sample text"', '"Sample text"'],
  number: ["42", "42"],
  money: ["12500", "12500"],
  date: ['"2026-03-01"', 'new Date("2026-03-01")'],
  boolean: ["true", "true"],
};
const CHANGED: Record<FieldType, [input: string, stored: string]> = {
  text: ['"Changed"', '"Changed"'],
  longtext: ['"Changed text"', '"Changed text"'],
  number: ["7", "7"],
  money: ["999", "999"],
  date: ['"2026-04-01"', 'new Date("2026-04-01")'],
  boolean: ["false", "false"],
};

function pgColumn(f: FieldSpec): string {
  const col = snake(f.name);
  const base = {
    text: `text("${col}")`,
    longtext: `text("${col}")`,
    number: `integer("${col}")`,
    money: `integer("${col}")`,
    date: `timestamp("${col}", { withTimezone: true })`,
    boolean: `boolean("${col}").notNull().default(false)`,
  }[f.type];
  return `    ${f.name}: ${base}${f.type !== "boolean" && !f.optional ? ".notNull()" : ""},`;
}

function sqliteColumn(f: FieldSpec): string {
  const col = snake(f.name);
  const base = {
    text: `text("${col}")`,
    longtext: `text("${col}")`,
    number: `integer("${col}")`,
    money: `integer("${col}")`,
    date: `integer("${col}", { mode: "timestamp_ms" })`,
    boolean: `integer("${col}", { mode: "boolean" }).notNull().default(false)`,
  }[f.type];
  return `    ${f.name}: ${base}${f.type !== "boolean" && !f.optional ? ".notNull()" : ""},`;
}

/** The input for one field, inside a Field (or a checkbox on its own). */
function inputJsx(f: FieldSpec, indent: string): string {
  const req = f.optional ? "" : " required";
  const value = `defaultValue={v("${f.name}", inputValue("${f.type}", record?.${f.name}))}`;
  const label = fieldLabel(f.name);
  if (f.type === "boolean") {
    return [
      `${indent}<div>`,
      `${indent}  <input type="hidden" name="${f.name}" value="false" />`,
      `${indent}  <Checkbox`,
      `${indent}    key={String(record?.${f.name} ?? false)}`,
      `${indent}    id="${f.name}"`,
      `${indent}    name="${f.name}"`,
      `${indent}    value="true"`,
      `${indent}    label="${label}"`,
      `${indent}    defaultChecked={v("${f.name}", inputValue("boolean", record?.${f.name} ?? false)) === "true"}`,
      `${indent}  />`,
      `${indent}</div>`,
    ].join("\n");
  }
  const control =
    f.type === "longtext"
      ? `<Textarea id="${f.name}" name="${f.name}"${req} ${value} />`
      : f.type === "number"
        ? `<Input id="${f.name}" name="${f.name}" type="number" step="1" inputMode="numeric"${req} ${value} />`
        : f.type === "money"
          ? `<Input id="${f.name}" name="${f.name}" type="number" min="0" step="0.01" inputMode="decimal"${req} ${value} />`
          : f.type === "date"
            ? `<Input id="${f.name}" name="${f.name}" type="date"${req} ${value} />`
            : `<Input id="${f.name}" name="${f.name}"${req} ${value} />`;
  const shown = f.type === "money" ? `${label} (USD)` : label;
  return [
    `${indent}<Field label="${shown}" htmlFor="${f.name}" error={err("${f.name}")}>`,
    `${indent}  ${control}`,
    `${indent}</Field>`,
  ].join("\n");
}

const guardName = (f: FieldSpec) => `canEdit${f.name.charAt(0).toUpperCase()}${f.name.slice(1)}`;
const guardSlug = (spec: ResourceSpec, f: FieldSpec) => `${spec.name}:edit_${snake(f.name)}`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const sorted = (xs: Iterable<string>) => [...new Set(xs)].sort((a, b) => a.localeCompare(b));

/** Every %%TOKEN%% and flag the resource templates use. */
export function templateValues(spec: ResourceSpec): { tokens: Record<string, string>; flags: Record<string, boolean> } {
  const one = spec.singular;
  const fields = spec.fields;
  const plain = fields.filter((f) => !f.guarded);
  const guarded = fields.filter((f) => f.guarded);
  const title = titleField(spec);
  const status = spec.statuses !== null;
  const label = spec.label;
  const oneLabel = spec.singularLabel;

  const permissions = [
    [`${spec.name}:view`, spec.assignee ? `View ${lower(label)} assigned to you` : `View ${lower(label)}`],
    ...(spec.assignee ? [[`${spec.name}:view_all`, `View every ${lower(oneLabel)}, not only the ones assigned to you`]] : []),
    [`${spec.name}:create`, `Create ${lower(label)}`],
    [`${spec.name}:edit`, `Edit ${lower(label)}`],
    [`${spec.name}:delete`, `Delete ${lower(label)}`],
    ...guarded.map((f) => [guardSlug(spec, f), `Set or change the ${lower(fieldLabel(f.name))} of ${lower(label)}`]),
  ];

  const formSpec = [
    ...fields.map((f) => `  ${f.name}: "${f.type}",`),
    ...(status ? ['  status: "status",'] : []),
    ...(spec.assignee ? ['  assigneeId: "assignee",'] : []),
  ];

  const pgImports = new Set(["pgTable", "timestamp", "uuid"]);
  const sqliteImports = new Set(["integer", "sqliteTable", "text"]);
  if (spec.assignee) {
    pgImports.add("index");
    sqliteImports.add("index");
  }
  if (status || fields.some((f) => f.type === "text" || f.type === "longtext")) pgImports.add("text");
  if (fields.some((f) => f.type === "number" || f.type === "money")) pgImports.add("integer");
  if (fields.some((f) => f.type === "boolean")) pgImports.add("boolean");

  const uiImports = new Set(["Card", "Field", "Fieldset", "Grid", "Stack"]);
  if (fields.some((f) => ["text", "number", "money", "date"].includes(f.type))) uiImports.add("Input");
  if (fields.some((f) => f.type === "longtext")) uiImports.add("Textarea");
  if (fields.some((f) => f.type === "boolean")) uiImports.add("Checkbox");
  if (status || spec.assignee) uiImports.add("Select");

  const listUi = new Set(["EmptyState", "LinkButton", "PageHeader", "Table", "TBody", "Td", "TextLink", "Th", "THead", "Tr"]);
  if (status) listUi.add("Badge");
  if (spec.assignee) listUi.add("Text");

  const listed = fields.filter((f) => f === title || f.type !== "longtext");
  const right = (f: FieldSpec) => (f.type === "number" || f.type === "money" ? ' align="right"' : "");
  const headers = [
    ...listed.map((f) => `              <Th${right(f)}>${fieldLabel(f.name)}</Th>`),
    ...(spec.assignee ? ["              <Th>Assignee</Th>"] : []),
    ...(status ? ["              <Th>Status</Th>"] : []),
  ];
  const cells = [
    ...listed.map((f) =>
      f === title
        ? [
            "                <Td>",
            `                  <TextLink href={\`/${spec.name}/\${record.id}\`} LinkComponent={Link}>`,
            `                    {displayValue("${f.type}", record.${f.name})}`,
            "                  </TextLink>",
            "                </Td>",
          ].join("\n")
        : `                <Td${right(f)}>{displayValue("${f.type}", record.${f.name})}</Td>`,
    ),
    ...(spec.assignee
      ? ['                <Td>{record.assigneeId ? (nameOf.get(record.assigneeId) ?? "—") : <Text tone="muted">Unassigned</Text>}</Td>']
      : []),
    ...(status ? ['                <Td>\n                  <Badge tone="neutral">{statusLabel(record.status)}</Badge>\n                </Td>'] : []),
  ];

  const required = plain.filter((f) => !f.optional && f.type !== "boolean");
  const changed = plain[0]!;
  const firstGuard = guarded[0];

  const tokens: Record<string, string> = {
    RES: spec.name,
    RES_TABLE: snake(spec.name),
    RES_CAMEL: camel(spec.name),
    RES_PASCAL: pascal(spec.name),
    ONE: one,
    ONE_CAMEL: camel(one),
    ONE_PASCAL: pascal(one),
    ONE_CONST: snake(one).toUpperCase(),
    LABEL: label,
    LABEL_LOWER: lower(label),
    ONE_LABEL: oneLabel,
    ONE_LABEL_LOWER: lower(oneLabel),
    DEFAULT_STATUS: spec.statuses?.[0] ?? "",
    STATUS_VALUES: (spec.statuses ?? []).map((s) => `"${s}"`).join(", "),
    PERMISSIONS: permissions.map(([slug, text]) => `  "${slug}": ${JSON.stringify(text)},`).join("\n"),
    RECORD_FIELDS: fields.map((f) => `  ${f.name}: ${TS_TYPE[f.type]}${f.optional ? " | null" : ""};`).join("\n"),
    FIELD_PERMISSIONS: guarded.map((f) => `  ${f.name}: "${guardSlug(spec, f)}",`).join("\n"),
    AUDIT_FIELDS: [...fields.map((f) => f.name), ...(status ? ["status"] : []), ...(spec.assignee ? ["assigneeId"] : [])].map((n) => `"${n}"`).join(", "),
    FORM_SPEC: formSpec.join("\n"),
    CREATE_SCHEMA_FIELDS: fields
      .map((f) => {
        const [req, opt] = SCHEMA[f.type];
        if (f.type === "boolean") return `  ${f.name}: fields.boolean().optional(),`;
        return f.optional ? `  ${f.name}: fields.${opt}().optional(),` : `  ${f.name}: fields.${req}(),`;
      })
      .join("\n"),
    CREATE_VALUES: fields
      .map((f) => `        ${f.name}: input.${f.name}${f.type === "boolean" ? " ?? false" : f.optional ? " ?? null" : ""},`)
      .join("\n"),
    PG_IMPORTS: sorted(pgImports).join(", "),
    PG_COLUMNS: fields.map(pgColumn).join("\n"),
    SQLITE_IMPORTS: sorted(sqliteImports).join(", "),
    SQLITE_COLUMNS: fields.map(sqliteColumn).join("\n"),
    UI_IMPORTS: sorted(uiImports).join(", "),
    KIT_IMPORTS: sorted(["inputValue", ...(status ? ["statusLabel"] : [])]).join(", "),
    FORM_FIELDS: plain.filter((f) => f.type !== "longtext").map((f) => inputJsx(f, "            ")).join("\n"),
    FORM_WIDE_FIELDS: plain.filter((f) => f.type === "longtext").map((f) => inputJsx(f, "          ")).join("\n"),
    GUARDED_FORM_FIELDS: guarded
      .map((f) =>
        [
          `      <Card title="${fieldLabel(f.name)}">`,
          `        <Fieldset`,
          `          disabled={!${guardName(f)}}`,
          `          description={!${guardName(f)} ? "Only people with the ${guardSlug(spec, f)} permission can change this." : undefined}`,
          `        >`,
          inputJsx(f, "          "),
          `        </Fieldset>`,
          `      </Card>`,
        ].join("\n"),
      )
      .join("\n"),
    GUARD_HOOKS: guarded.map((f) => `  const ${guardName(f)} = useCan("${guardSlug(spec, f)}");`).join("\n"),
    GUARD_NAMES: guarded.map((f) => `, ${guardName(f)}`).join(""),
    GUARD_OR: guarded.map((f) => ` || ${guardName(f)}`).join(""),
    LIST_UI_IMPORTS: sorted(listUi).join(", "),
    LIST_KIT_IMPORTS: sorted(["displayValue", ...(status ? ["statusLabel"] : [])]).join(", "),
    LIST_HEADERS: headers.join("\n"),
    LIST_CELLS: cells.join("\n"),
    TITLE_FIELD: title.name,
    TITLE_KIND: title.type,
    VALID_INPUT: required.map((f) => `  ${f.name}: ${SAMPLE[f.type][0]},`).join("\n"),
    UPDATE_INPUT: `${changed.name}: ${CHANGED[changed.type][0]}`,
    UPDATE_EXPECTED: `${changed.name}: ${CHANGED[changed.type][1]}`,
    VIEW_ALL_ARG: spec.assignee ? `, "${spec.name}:view_all"` : "",
    GUARDED_FIELD: firstGuard?.name ?? "",
    GUARDED_SLUG: firstGuard ? guardSlug(spec, firstGuard) : "",
    GUARDED_VALUE: firstGuard ? SAMPLE[firstGuard.type][0] : "",
    GUARDED_EXPECTED: firstGuard ? SAMPLE[firstGuard.type][1] : "",
  };
  const flags = { ASSIGNEE: spec.assignee, STATUS: status, GUARDED: guarded.length > 0 };
  return { tokens, flags };
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** templates/resource/<part> folders this stack needs, or an error naming what is missing. */
export function resourceParts(templatesRoot: string, selection: Selection): string[] {
  const root = join(templatesRoot, "resource");
  const parts = ["core", join("db", selection.db), join("framework", selection.framework)];
  const missing = parts.filter((p) => !existsSync(join(root, p)));
  if (missing.length) {
    throw new Error(
      `create-wardstack add does not support ${missing.map((m) => m.replace(/\\/g, "/").replace("/", " ")).join(" and ")} yet.`,
    );
  }
  return parts.map((p) => join(root, p));
}

/** The resource's own files: project path -> content. */
export function renderResource(templatesRoot: string, selection: Selection, spec: ResourceSpec): Map<string, string> {
  const { tokens, flags } = templateValues(spec);
  const files = new Map<string, string>();
  for (const part of resourceParts(templatesRoot, selection)) {
    for (const src of walk(part)) {
      const rel = relative(part, src).split("\\").join("/").replaceAll("__RES__", spec.name);
      if (files.has(rel)) throw new Error(`Two resource templates write ${rel}.`);
      // LF everywhere: a template checked out with CRLF must not give a file with mixed line endings.
      files.set(rel, renderTemplate(readFileSync(src, "utf8").replaceAll("\r\n", "\n"), tokens, flags, rel));
    }
  }
  return files;
}

// ---------- barrels ----------

const HEADER = `// Generated by create-wardstack from the "resources" list in wardstack.json. Do not edit:
// \`npx create-wardstack add resource <name>\` rewrites this file.
`;

/**
 * The generated barrels for these resources. With none, they are exactly the
 * empty barrels every new project starts with (src/server/* ones are omitted:
 * nothing imports them before the first resource).
 */
export function renderBarrels(resources: ResourceSpec[]): Map<string, string> {
  const files = new Map<string, string>();
  const regs = resources.map((r) => ({ r, one: camel(r.singular), from: `./${r.name}/registry` }));
  const imports = (names: (o: (typeof regs)[number]) => string[]) =>
    regs.map((o) => `import { ${names(o).join(", ")} } from "${o.from}";\n`).join("");
  const spread = (name: (o: (typeof regs)[number]) => string) =>
    regs.length ? `{\n${regs.map((o) => `  ...${name(o)},\n`).join("")}}` : "{}";

  files.set(
    "src/resources/permissions.ts",
    `${HEADER}${regs.length ? `\n${imports((o) => [`${o.one}Permissions`])}` : ""}
/** The permissions of resources added with \`create-wardstack add\`, spread into permissions.config.ts. */
export const resourcePermissions = ${spread((o) => `${o.one}Permissions`)} as const satisfies Record<string, string>;
`,
  );
  files.set(
    "src/resources/audit.ts",
    `${HEADER}${regs.length ? `\n${imports((o) => [`${o.one}AuditActions`, `${o.one}AuditResourceTypes`])}` : ""}
/** Audit actions of added resources, with their labels, spread into AUDIT_ACTIONS (src/wardstack/audit.ts). */
export const resourceAuditActions = ${spread((o) => `${o.one}AuditActions`)} as const satisfies Record<string, string>;

/** Audit resource types of added resources, with their labels, spread into AUDIT_RESOURCE_TYPES. */
export const resourceAuditResourceTypes = ${spread((o) => `${o.one}AuditResourceTypes`)} as const satisfies Record<string, string>;
`,
  );
  files.set(
    "src/resources/visibility.ts",
    `${HEADER}
import type { RecordTypeRule } from "../wardstack/record-types";
${imports((o) => [`${o.one}RecordType`])}
/** The record types of added resources and their visibility rule, spread into recordTypes. */
export const resourceRecordTypes = [${regs.map((o) => `${o.one}RecordType`).join(", ")}] as const satisfies readonly RecordTypeRule[];
`,
  );
  files.set(
    "src/resources/nav.ts",
    `${HEADER}
import type { NavItemDefinition } from "../wardstack/contracts";
${imports((o) => [`${o.one}NavItem`])}
/** Sidebar items of added resources, spread into each framework's nav.ts. */
export const resourceNavItems: NavItemDefinition[] = [${regs.map((o) => `${o.one}NavItem`).join(", ")}];
`,
  );
  if (resources.length) {
    files.set(
      "src/server/db/resources/index.ts",
      `${HEADER}\n${resources.map((r) => `export { ${camel(r.name)}Store } from "./${r.name}";\n`).join("")}`,
    );
    files.set(
      "src/server/resources.ts",
      `${HEADER}
/**
 * The services of added resources, wired to this project's adapters (like
 * src/server/services.ts). Pages, server actions and API routes import them from here.
 */
import { authz } from "@/server/authz";
import { store } from "@/server/db";
${resources.map((r) => `import { create${pascal(r.name)}Service } from "@/resources/${r.name}/service";\n`).join("")}import { ${resources.map((r) => `${camel(r.name)}Store`).join(", ")} } from "@/server/db/resources";

${resources.map((r) => `export const ${camel(r.name)}Service = create${pascal(r.name)}Service(${camel(r.name)}Store, store, authz);\n`).join("")}`,
    );
  }
  return files;
}
