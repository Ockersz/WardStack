import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

/**
 * The file behind a local `file:` URL, or null for remote (libsql://, https://)
 * and in-memory databases. Accepts file:./data/app.db, file:/abs/app.db,
 * file:///abs/app.db and file:C:/abs/app.db.
 * Relative imports only: drizzle.config.ts imports this file too.
 */
export function localDatabaseFile(url: string): string | null {
  if (!url.startsWith("file:")) return null;
  let path = decodeURIComponent(url.slice("file:".length).split("?")[0] ?? "");
  if (path.startsWith("//")) path = path.replace(/^\/\/[^/]*/, ""); // file://localhost/x or file:///x
  if (/^\/[A-Za-z]:/.test(path)) path = path.slice(1); // file:///C:/x on Windows
  if (!path || path === ":memory:") return null;
  return resolve(path);
}

/** Creates the folder of a local database file (e.g. ./data/), so a fresh clone works without setup steps. */
export function ensureLocalDatabaseFolder(url: string): void {
  const file = localDatabaseFile(url);
  if (file) mkdirSync(dirname(file), { recursive: true });
}
