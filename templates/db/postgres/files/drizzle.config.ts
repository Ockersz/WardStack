import { defineConfig } from "drizzle-kit";

try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: use the real environment.
}

/**
 * Every adapter adds its tables as a file in src/server/db/schema/.
 * Schema files import each other with relative paths (drizzle-kit ignores tsconfig paths).
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/server/db/schema/*.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
  strict: true,
});
