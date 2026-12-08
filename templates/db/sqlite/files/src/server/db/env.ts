import { z } from "zod";
import { parseEnv } from "../../wardstack/env";

const dbEnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (v) => /^(file:|libsql:\/\/|https?:\/\/|wss?:\/\/)/.test(v),
      "DATABASE_URL must be a file: URL (e.g. file:./data/app.db) or a libsql://, https:// or wss:// URL",
    ),
  /** Only for remote (Turso) databases. */
  DATABASE_AUTH_TOKEN: z.string().optional(),
});

let cached: z.infer<typeof dbEnvSchema> | undefined;

export function getDbEnv() {
  if (!cached) cached = parseEnv(dbEnvSchema, "db/sqlite");
  return cached;
}
