import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Adapter, Kind, Manifest } from "../src/registry.js";

/** Creates a temp folder with the given files ({ "a/b.txt": "..." }). Objects are written as JSON. */
export function makeTree(files: Record<string, string | object>): string {
  const root = mkdtempSync(join(tmpdir(), "wardstack-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, typeof content === "string" ? content : JSON.stringify(content, null, 2));
  }
  return root;
}

export function cleanup(...dirs: string[]) {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
}

export function adapter(kind: Kind, id: string, manifest: Manifest = {}, status: Adapter["status"] = "stable"): Adapter {
  return { kind, id, label: id, status, dir: `/fake/${kind}/${id}`, manifest: { kind, id, ...manifest } };
}

/** A minimal valid template tree with one adapter per kind. `extra` adds or overrides files. */
export function fixtureTemplates(extra: Record<string, string | object> = {}): string {
  const manifest = (kind: string, id: string) => ({ kind, id, label: id, status: "stable" });
  return makeTree({
    "core/template.json": { kind: "core", id: "core" },
    "core/files/README.md": "# %%BRAND_NAME%%",
    "framework/fw/template.json": manifest("framework", "fw"),
    "framework/fw/files/app.ts": 'export const name = "%%PROJECT_NAME%%";',
    "ui/kit/template.json": manifest("ui", "kit"),
    "ui/kit/files/src/ui/index.ts": "export {};",
    "db/store/template.json": manifest("db", "store"),
    "db/store/files/src/server/db/index.ts": "export {};",
    "auth/model/template.json": manifest("auth", "model"),
    "auth/model/files/src/server/authz/index.ts": "export {};",
    "tenancy/one/template.json": manifest("tenancy", "one"),
    "tenancy/one/files/src/tenancy/scope.ts": "export {};",
    ...extra,
  });
}
