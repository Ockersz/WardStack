import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { getDbEnv } from "./env";
import { ensureLocalDatabaseFolder, localDatabaseFile } from "./local-file";

/**
 * One libSQL client per process (it pools its own connections). Cached on
 * globalThis so Next.js dev hot reloads do not open a new one on every change.
 * Created lazily so `next build` does not need a database.
 *
 * Local files get, before the first query runs:
 *   - PRAGMA journal_mode = WAL  (stored in the file: readers never block the
 *     writer, so concurrent Next.js requests behave)
 *   - PRAGMA foreign_keys = ON   (ON DELETE CASCADE / SET NULL). libSQL turns it
 *     on for every pooled connection; we set it and then VERIFY it, and if it is
 *     off every query fails (fail closed) instead of silently skipping cascades.
 * Remote Turso databases manage both themselves.
 */
const g = globalThis as unknown as { __wardstackLibsql?: Client; __wardstackDb?: LibSQLDatabase };

/** Client methods that reach the database. Each waits for `ready` first. */
const QUERY_METHODS = new Set<PropertyKey>(["execute", "batch", "migrate", "transaction", "executeMultiple"]);

function afterInit(client: Client, ready: Promise<void>): Client {
  return new Proxy(client, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target) as unknown;
      if (typeof value !== "function" || prop === "constructor") return value;
      // Bound to the real client: its methods use #private fields, which a Proxy `this` cannot reach.
      if (!QUERY_METHODS.has(prop)) return value.bind(target);
      return async (...args: unknown[]) => {
        await ready;
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

async function initialize(client: Client): Promise<void> {
  await client.execute("PRAGMA journal_mode = WAL");
  await client.execute("PRAGMA foreign_keys = ON");
  const { rows } = await client.execute("PRAGMA foreign_keys");
  if (Number(rows[0]?.[0]) !== 1) {
    throw new Error("SQLite foreign key enforcement is off: refusing to run queries (ON DELETE CASCADE would be skipped).");
  }
}

export function getDb(): LibSQLDatabase {
  if (!g.__wardstackDb) {
    const { DATABASE_URL, DATABASE_AUTH_TOKEN } = getDbEnv();
    ensureLocalDatabaseFolder(DATABASE_URL);
    // busy timeout: a write waits up to 5 s for another connection's transaction instead of failing.
    const raw = createClient({ url: DATABASE_URL, authToken: DATABASE_AUTH_TOKEN, timeout: 5000 });
    const ready = localDatabaseFile(DATABASE_URL) ? initialize(raw) : Promise.resolve();
    // Avoid an unhandled rejection; the error is rethrown by every query.
    ready.catch(() => undefined);
    g.__wardstackLibsql = raw;
    g.__wardstackDb = drizzle(afterInit(raw, ready));
  }
  return g.__wardstackDb;
}

/** For scripts (seed) so the process can exit. */
export async function closeDb(): Promise<void> {
  g.__wardstackLibsql?.close();
  g.__wardstackLibsql = undefined;
  g.__wardstackDb = undefined;
}
