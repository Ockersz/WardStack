#!/usr/bin/env node
import * as p from "@clack/prompts";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import pc from "picocolors";
import {
  brandTheme,
  DEFAULT_COLOR,
  logoText,
  titleCase,
  toProjectName,
  validateBrandName,
  validateHexColor,
  validateProjectName,
} from "./brand.js";
import { ADD_HELP, runAdd } from "./add.js";
import { compose } from "./compose.js";
import {
  findTemplatesRoot,
  incompatibility,
  KIND_LABELS,
  KINDS,
  listCombos,
  loadAdapters,
  PLANNED,
  type Adapter,
  type Kind,
} from "./registry.js";

const HELP = `
Usage: create-wardstack [directory] [options]
       create-wardstack add resource <name> [options]   (in an existing project; add --help)

Options:
  --brand <name>        Client brand name (default: from directory)
  --color <hex>         Primary brand color, e.g. #0f766e
  --framework <id>      nextjs (default) | tanstack
  --ui <id>             tailwind (default) | mui | vanilla
  --db <id>             postgres (default) | sqlite
  --auth <id>           rbac (default) | abac | rebac
  --tenancy <id>        single (default) | multi
  --multi-tenant        Same as --tenancy multi
  -y, --yes             Use defaults for anything not given; no prompts
  --no-install          Skip installing dependencies
  --no-git              Skip git init
  --list-combos         Print supported combinations as JSON and exit (add --beta to include beta adapters)
  -v, --version         Print version
  -h, --help            Show this help
`;

function cliVersion(): string {
  const pkgPath = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
  return (JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string }).version;
}

function packageManager(): "npm" | "pnpm" | "yarn" | "bun" {
  const ua = process.env.npm_config_user_agent ?? "";
  if (ua.startsWith("pnpm")) return "pnpm";
  if (ua.startsWith("yarn")) return "yarn";
  if (ua.startsWith("bun")) return "bun";
  return "npm";
}

function bail(message: string): never {
  p.cancel(message);
  process.exit(1);
}

function unwrap<T>(value: T): Exclude<T, symbol> {
  if (p.isCancel(value)) bail("Cancelled.");
  return value as Exclude<T, symbol>;
}

async function main() {
  // `add` is a reserved first argument: to create a project in a folder named "add", write ./add.
  if (process.argv[2] === "add") {
    if (process.argv.length === 3) return void console.log(ADD_HELP);
    return runAdd(process.argv.slice(3), findTemplatesRoot(), cliVersion());
  }

  const { values: args, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      brand: { type: "string" },
      color: { type: "string" },
      framework: { type: "string" },
      ui: { type: "string" },
      db: { type: "string" },
      auth: { type: "string" },
      tenancy: { type: "string" },
      "multi-tenant": { type: "boolean" },
      yes: { type: "boolean", short: "y" },
      "no-install": { type: "boolean" },
      "no-git": { type: "boolean" },
      "list-combos": { type: "boolean" },
      beta: { type: "boolean" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });

  if (args.help) return void console.log(HELP);
  if (args.version) return void console.log(cliVersion());

  const templatesRoot = findTemplatesRoot();
  const all = loadAdapters(templatesRoot);

  if (args["list-combos"]) {
    return void console.log(JSON.stringify(listCombos(all, args.beta ? ["stable", "beta"] : ["stable"]), null, 2));
  }

  if (args["multi-tenant"]) {
    if (args.tenancy && args.tenancy !== "multi") bail(`--multi-tenant conflicts with --tenancy ${args.tenancy}.`);
    args.tenancy = "multi";
  }

  const interactive = !args.yes && process.stdin.isTTY === true;
  p.intro(`${pc.bgCyan(pc.black(" create-wardstack "))} ${pc.dim(`v${cliVersion()}`)}`);

  // Directory and package name
  let dirInput = positionals[0];
  if (!dirInput) {
    dirInput = interactive
      ? unwrap(
          await p.text({
            message: "Project directory",
            placeholder: "my-app",
            defaultValue: "my-app",
            validate: (v) => validateProjectName(toProjectName(v || "my-app")),
          }),
        )
      : "my-app";
  }
  const targetDir = resolve(dirInput);
  const projectName = toProjectName(basename(targetDir));
  const nameError = validateProjectName(projectName);
  if (nameError) bail(`Invalid project name "${projectName}": ${nameError}`);
  if (existsSync(targetDir) && readdirSync(targetDir).length > 0) bail(`${targetDir} already exists and is not empty.`);

  // Brand
  let brand = args.brand ?? (interactive ? undefined : titleCase(projectName));
  if (brand === undefined) {
    brand = unwrap(
      await p.text({
        message: "Client brand name",
        placeholder: titleCase(projectName),
        defaultValue: titleCase(projectName),
        validate: (v) => validateBrandName(v || titleCase(projectName)),
      }),
    );
  }
  brand = brand.trim();
  const brandError = validateBrandName(brand);
  if (brandError) bail(`Invalid brand name: ${brandError}`);

  let color = args.color ?? (interactive ? undefined : DEFAULT_COLOR);
  if (color === undefined) {
    color = unwrap(
      await p.text({
        message: "Primary brand color (hex)",
        placeholder: DEFAULT_COLOR,
        defaultValue: DEFAULT_COLOR,
        validate: (v) => validateHexColor(v || DEFAULT_COLOR),
      }),
    );
  }
  const colorError = validateHexColor(color);
  if (colorError) bail(`Invalid color: ${colorError}`);

  // Stack choices
  const chosen = {} as Record<Kind, Adapter>;
  for (const kind of KINDS) {
    const available = all[kind];
    if (!available.length) bail(`No ${kind} adapters found in ${templatesRoot}.`);
    const flag = args[kind];
    let id: string;
    if (flag) {
      id = flag;
    } else if (!interactive || available.length === 1 && PLANNED[kind].length === 0) {
      id = available[0]!.id;
    } else {
      id = unwrap(
        await p.select<string>({
          message: KIND_LABELS[kind],
          initialValue: available[0]!.id,
          options: [
            ...available.map((a) => ({
              value: a.id,
              label: a.label,
              hint: a.status === "beta" ? `beta${a.hint ? ` · ${a.hint}` : ""}` : a.hint,
            })),
            ...PLANNED[kind].map((x) => ({ value: x.id, label: x.label, hint: "coming soon", disabled: true })),
          ],
        }),
      );
    }
    const adapter = available.find((a) => a.id === id);
    if (!adapter) {
      const planned = PLANNED[kind].some((x) => x.id === id);
      bail(
        planned
          ? `${KIND_LABELS[kind]} "${id}" is on the roadmap but not released yet.`
          : `Unknown ${kind} "${id}". Available: ${available.map((a) => a.id).join(", ")}`,
      );
    }
    chosen[kind] = adapter;
  }

  const conflict = incompatibility(KINDS.map((k) => chosen[k]));
  if (conflict) bail(conflict);

  // Generate
  const theme = brandTheme(color);
  const summary = KINDS.map((k) => chosen[k].label).join(" + ");
  const s = p.spinner();
  s.start("Generating project");
  let result: ReturnType<typeof compose>;
  try {
    result = compose({
      templatesRoot,
      targetDir,
      projectName,
      adapters: chosen,
      cliVersion: cliVersion(),
      vars: {
        PROJECT_NAME: projectName,
        DB_NAME: projectName.replace(/[^a-z0-9_]/g, "_"),
        BRAND_NAME: brand,
        LOGO_TEXT: logoText(brand),
        PRIMARY: theme.primary,
        PRIMARY_FOREGROUND: theme.primaryForeground,
        SIDEBAR_BG: theme.sidebarBg,
        SIDEBAR_FOREGROUND: theme.sidebarForeground,
        STACK_SUMMARY: summary,
      },
    });
  } catch (e) {
    s.stop("Generation failed");
    bail((e as Error).message);
  }
  s.stop(`Generated ${result.files.length} files from ${result.layers.length} layers`);
  p.note(result.layers.map((l) => `• ${l.name}`).join("\n"), "Layers");

  if (!args["no-git"]) {
    const git = spawnSync("git", ["init", "-q"], { cwd: targetDir, stdio: "ignore" });
    if (git.status !== 0) p.log.warn("git init failed; skipping.");
  }

  const pm = packageManager();
  if (!args["no-install"]) {
    p.log.step(`Installing dependencies with ${pm} …`);
    // Windows runs npm/pnpm/yarn through a shell (they are .cmd files). One command
    // string, not an argument list: Node 24 deprecates arguments with shell: true
    // (DEP0190). `pm` is one of four fixed names, never user input.
    const install =
      process.platform === "win32"
        ? spawnSync(`${pm} install`, { cwd: targetDir, stdio: "inherit", shell: true })
        : spawnSync(pm, ["install"], { cwd: targetDir, stdio: "inherit" });
    if (install.status !== 0) p.log.warn(`${pm} install failed. Run it yourself inside the project.`);
  }

  const rel = relative(process.cwd(), targetDir) || ".";
  const run = pm === "npm" ? "npm run" : pm;
  p.note(
    [
      `cd ${rel}`,
      ...(args["no-install"] ? [`${pm} install`] : []),
      `${run} setup    ${pc.dim("# database up, migrate, seed")}`,
      `${run} dev`,
      "",
      `Sign in at http://localhost:3000 with ${pc.cyan("admin@demo.com")} / ${pc.cyan("demo1234")}`,
      `Rebrand: ${pc.cyan("wardstack.config.ts")}   Permissions: ${pc.cyan("permissions.config.ts")}`,
    ].join("\n"),
    "Next steps",
  );
  p.outro(`${brand} is ready: ${summary}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
