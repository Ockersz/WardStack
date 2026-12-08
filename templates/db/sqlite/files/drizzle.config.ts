import { defineConfig } from "drizzle-kit";
import { ensureLocalDatabaseFolder } from "./src/server/db/local-file";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: use the real environment.
}

const url = process.env.DATABASE_URL ?? "";
// `db:migrate` may be the first thing to touch the database: create ./data/ for it.
ensureLocalDatabaseFolder(url);

/**
 * Every adapter adds its tables as a file in src/server/db/schema/.
 * Schema files import each other with relative paths (drizzle-kit ignores tsconfig paths).
 * The "turso" dialect uses the same libSQL client as the app, for local files and Turso alike.
 */
export default defineConfig({
  dialect: "turso",
  schema: "./src/server/db/schema/*.ts",
  out: "./drizzle",
  dbCredentials: { url, authToken: process.env.DATABASE_AUTH_TOKEN },
  strict: true,
});
