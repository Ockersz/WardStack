import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, sep } from "node:path";
import { KINDS, readManifest, type Adapter, type EnvEntry, type Kind, type Manifest } from "./registry.js";

export interface Layer {
  /** e.g. "core", "framework/nextjs", "auth/rbac+db/postgres" */
  name: string;
  dir: string;
  manifest: Manifest;
}

export interface ComposeOptions {
  templatesRoot: string;
  targetDir: string;
  projectName: string;
  adapters: Record<Kind, Adapter>;
  vars: Record<string, string>;
  cliVersion: string;
}

const TEXT_EXTENSIONS = new Set([
  ".ts", ".tsx", ".mts", ".cts", ".js", ".mjs", ".cjs", ".json", ".md", ".css", ".yml", ".yaml", ".html", ".txt", ".sql", ".svg", "",
]);
const TOKEN = /%%([A-Z][A-Z0-9_]*)%%/g;

/**
 * Layer order: core, then each adapter, then each adapter's `with/<kind>-<id>`
 * pair folder for every other selected adapter. Pair folders hold the code that
 * only makes sense for a combination (e.g. RBAC tables for Postgres).
 */
export function resolveLayers(templatesRoot: string, adapters: Record<Kind, Adapter>): Layer[] {
  const layers: Layer[] = [{ name: "core", dir: join(templatesRoot, "core"), manifest: readManifest(join(templatesRoot, "core")) }];
  for (const kind of KINDS) {
    const a = adapters[kind];
    layers.push({ name: `${kind}/${a.id}`, dir: a.dir, manifest: a.manifest });
  }
  for (const kind of KINDS) {
    const a = adapters[kind];
    for (const other of KINDS) {
      if (other === kind) continue;
      const pairDir = join(a.dir, "with", `${other}-${adapters[other].id}`);
      if (existsSync(pairDir)) {
        layers.push({ name: `${kind}/${a.id}+${other}/${adapters[other].id}`, dir: pairDir, manifest: readManifest(pairDir) });
      }
    }
  }
  return layers;
}

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function fillTokens(text: string, vars: Record<string, string>, file: string): string {
  return text.replace(TOKEN, (_m, key: string) => {
    if (!(key in vars)) throw new Error(`Unknown template token %%${key}%% in ${file}`);
    return vars[key]!;
  });
}

function mergeRecord(target: Record<string, string>, source: Record<string, string> | undefined, what: string, layer: string, owners: Map<string, string>) {
  for (const [k, v] of Object.entries(source ?? {})) {
    if (k in target && target[k] !== v) {
      throw new Error(`${what} conflict for "${k}": ${owners.get(`${what}:${k}`)} sets "${target[k]}", ${layer} sets "${v}".`);
    }
    target[k] = v;
    owners.set(`${what}:${k}`, layer);
  }
}

const sortKeys = (r: Record<string, string>) => Object.fromEntries(Object.entries(r).sort(([a], [b]) => a.localeCompare(b)));

export function compose(opts: ComposeOptions): { files: string[]; layers: Layer[] } {
  const layers = resolveLayers(opts.templatesRoot, opts.adapters);
  const written = new Map<string, string>();
  mkdirSync(opts.targetDir, { recursive: true });

  // 1. Files. Two layers writing the same path is a template bug: fail loudly.
  for (const layer of layers) {
    const filesDir = join(layer.dir, "files");
    for (const src of walk(filesDir)) {
      const rel = relative(filesDir, src).split(sep).join("/");
      if (written.has(rel)) throw new Error(`File collision: ${rel} comes from both ${written.get(rel)} and ${layer.name}.`);
      written.set(rel, layer.name);
      const dest = join(opts.targetDir, rel);
      mkdirSync(dirname(dest), { recursive: true });
      if (TEXT_EXTENSIONS.has(extname(src))) {
        writeFileSync(dest, fillTokens(readFileSync(src, "utf8"), opts.vars, `${layer.name}/${rel}`));
      } else {
        writeFileSync(dest, readFileSync(src));
      }
    }
  }

  // 2. package.json merged from every manifest.
  const owners = new Map<string, string>();
  const scripts: Record<string, string> = {};
  const dependencies: Record<string, string> = {};
  const devDependencies: Record<string, string> = {};
  for (const layer of layers) {
    mergeRecord(scripts, layer.manifest.scripts, "script", layer.name, owners);
    mergeRecord(dependencies, layer.manifest.dependencies, "dependency", layer.name, owners);
    mergeRecord(devDependencies, layer.manifest.devDependencies, "devDependency", layer.name, owners);
  }
  const pkg = {
    name: opts.projectName,
    version: "0.1.0",
    private: true,
    scripts,
    dependencies: sortKeys(dependencies),
    devDependencies: sortKeys(devDependencies),
    engines: { node: ">=20.12" },
  };
  writeFileSync(join(opts.targetDir, "package.json"), `${JSON.stringify(pkg, null, 2)}\n`);

  // 3. .env.example (committed) and .env (local, with generated secrets).
  const envExample: string[] = ["# Copy to .env and fill in. Never commit .env.", ""];
  const envLocal: string[] = ["# Local development settings. Not committed.", ""];
  const seen = new Set<string>();
  for (const layer of layers) {
    const entries: EnvEntry[] = layer.manifest.env ?? [];
    if (!entries.length) continue;
    envExample.push(`# --- ${layer.name} ---`);
    envLocal.push(`# --- ${layer.name} ---`);
    for (const e of entries) {
      if (seen.has(e.key)) throw new Error(`Env var ${e.key} is declared twice (second time in ${layer.name}).`);
      seen.add(e.key);
      const example = fillTokens(e.example, opts.vars, `${layer.name} env ${e.key}`);
      if (e.comment) {
        envExample.push(`# ${e.comment}`);
        envLocal.push(`# ${e.comment}`);
      }
      envExample.push(`${e.key}=${example}`);
      envLocal.push(`${e.key}=${e.generate === "secret" ? randomBytes(32).toString("base64url") : example}`);
    }
    envExample.push("");
    envLocal.push("");
  }
  writeFileSync(join(opts.targetDir, ".env.example"), envExample.join("\n"));
  writeFileSync(join(opts.targetDir, ".env"), envLocal.join("\n"));

  // 4. .gitignore (npm strips .gitignore files from packages, so it is generated).
  const ignore = [...new Set(layers.flatMap((l) => l.manifest.gitignore ?? []))];
  writeFileSync(join(opts.targetDir, ".gitignore"), `${ignore.join("\n")}\n`);

  // 5. Record what was generated, for future upgrade tooling.
  const record = {
    generator: "create-wardstack",
    version: opts.cliVersion,
    createdAt: new Date().toISOString(),
    selection: Object.fromEntries(KINDS.map((k) => [k, opts.adapters[k].id])),
    layers: layers.map((l) => l.name),
  };
  writeFileSync(join(opts.targetDir, "wardstack.json"), `${JSON.stringify(record, null, 2)}\n`);

  return { files: [...written.keys(), "package.json", ".env.example", ".env", ".gitignore", "wardstack.json"], layers };
}
