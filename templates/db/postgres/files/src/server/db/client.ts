import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getDbEnv } from "./env";

/**
 * One connection pool per process. Cached on globalThis so Next.js dev
 * hot reloads do not open a new pool on every change. Created lazily so
 * `next build` does not need a database.
 */
const g = globalThis as unknown as { __wardstackSql?: postgres.Sql; __wardstackDb?: PostgresJsDatabase };

export function getDb(): PostgresJsDatabase {
  if (!g.__wardstackDb) {
    g.__wardstackSql = postgres(getDbEnv().DATABASE_URL, { max: 10 });
    g.__wardstackDb = drizzle(g.__wardstackSql);
  }
  return g.__wardstackDb;
}

/** For scripts (seed) so the process can exit. */
export async function closeDb(): Promise<void> {
  await g.__wardstackSql?.end({ timeout: 5 });
  g.__wardstackSql = undefined;
  g.__wardstackDb = undefined;
}
