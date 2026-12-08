import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const KINDS = ["framework", "ui", "db", "auth", "tenancy"] as const;
export type Kind = (typeof KINDS)[number];
export type Selection = Record<Kind, string>;

export const KIND_LABELS: Record<Kind, string> = {
  framework: "Framework",
  ui: "UI / theme",
  db: "Database",
  auth: "Authorization model",
  tenancy: "Tenancy",
};

export interface EnvEntry {
  key: string;
  example: string;
  comment?: string;
  /** "secret": the CLI writes a random value into .env. */
  generate?: "secret";
}

/** Contents of templates/<kind>/<id>/template.json (and of with/<pair>/template.json). */
export interface Manifest {
  kind?: Kind | "core";
  id?: string;
  label?: string;
  hint?: string;
  status?: "stable" | "beta";
  /** Sort position among adapters of the same kind and status (lower first). The first stable one is the default. */
  order?: number;
  /** If set for a kind, only the listed ids of that kind may be combined with this adapter. */
  compatibleWith?: Partial<Record<Kind, string[]>>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
  env?: EnvEntry[];
  gitignore?: string[];
}

export interface Adapter {
  kind: Kind;
  id: string;
  label: string;
  hint?: string;
  status: "stable" | "beta";
  dir: string;
  manifest: Manifest;
}

/** Options on the roadmap: shown in prompts as "coming soon", not selectable. */
export const PLANNED: Record<Kind, { id: string; label: string }[]> = {
  framework: [
    { id: "turborepo", label: "Turborepo (React + NestJS/Fastify API)" },
    { id: "tanstack", label: "TanStack Start" },
  ],
  ui: [],
  db: [
    { id: "mysql", label: "MySQL (Drizzle)" },
    { id: "mongodb", label: "MongoDB" },
  ],
  auth: [
    { id: "rebac", label: "ReBAC (relationships, OpenFGA)" },
  ],
  tenancy: [],
};

/** templates/ next to the published package, or at the repo root during development. */
export function findTemplatesRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // Inside the repository (cli/src or cli/dist), the repo's templates/ is the source of truth:
  // `npm pack` leaves a copy in cli/templates that would otherwise go stale silently.
  // A published package has only the copy next to dist/.
  const repoRoot = join(here, "..", "..");
  const inRepo = existsSync(join(repoRoot, "cli", "package.json"));
  const candidates = inRepo
    ? [join(repoRoot, "templates"), join(here, "..", "templates")]
    : [join(here, "..", "templates"), join(repoRoot, "templates")];
  const found = candidates.find((c) => existsSync(join(c, "core", "template.json")));
  if (!found) throw new Error(`WardStack templates not found. Looked in:\n  ${candidates.join("\n  ")}`);
  return found;
}

export function readManifest(dir: string): Manifest {
  const file = join(dir, "template.json");
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Manifest;
  } catch (e) {
    throw new Error(`Invalid JSON in ${file}: ${(e as Error).message}`);
  }
}

export function loadAdapters(root: string): Record<Kind, Adapter[]> {
  const out = Object.fromEntries(KINDS.map((k) => [k, []])) as unknown as Record<Kind, Adapter[]>;
  for (const kind of KINDS) {
    const kindDir = join(root, kind);
    if (!existsSync(kindDir)) continue;
    for (const id of readdirSync(kindDir)) {
      const dir = join(kindDir, id);
      if (!statSync(dir).isDirectory()) continue;
      const manifest = readManifest(dir);
      if (manifest.kind !== kind || manifest.id !== id) {
        throw new Error(`${join(dir, "template.json")} must have "kind": "${kind}" and "id": "${id}".`);
      }
      out[kind].push({
        kind,
        id,
        label: manifest.label ?? id,
        hint: manifest.hint,
        status: manifest.status ?? "beta",
        dir,
        manifest,
      });
    }
    // Stable before beta, then by "order", then by id. The first one is the default.
    out[kind].sort(
      (a, b) =>
        Number(a.status !== "stable") - Number(b.status !== "stable") ||
        (a.manifest.order ?? 100) - (b.manifest.order ?? 100) ||
        a.id.localeCompare(b.id),
    );
  }
  return out;
}

/** Returns a reason if two selected adapters refuse each other, else null. */
export function incompatibility(adapters: Adapter[]): string | null {
  for (const a of adapters) {
    for (const b of adapters) {
      if (a === b) continue;
      const allowed = a.manifest.compatibleWith?.[b.kind];
      if (allowed && !allowed.includes(b.id)) {
        return `${a.kind} "${a.id}" does not support ${b.kind} "${b.id}" yet (supports: ${allowed.join(", ")}).`;
      }
    }
  }
  return null;
}

/** Every compatible combination of the given status levels. Used by tests and --list-combos. */
export function listCombos(all: Record<Kind, Adapter[]>, statuses: Adapter["status"][] = ["stable"]): Selection[] {
  let partial: Adapter[][] = [[]];
  for (const kind of KINDS) {
    const options = all[kind].filter((a) => statuses.includes(a.status));
    partial = partial.flatMap((picked) => options.map((a) => [...picked, a]));
  }
  return partial
    .filter((adapters) => !incompatibility(adapters))
    .map((adapters) => Object.fromEntries(adapters.map((a) => [a.kind, a.id])) as Selection);
}
