import { z } from "zod";
import { parseEnv } from "../../wardstack/env";

const dbEnvSchema = z.object({
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine((v) => /^postgres(ql)?:\/\//.test(v), "DATABASE_URL must start with postgres:// or postgresql://"),
});

let cached: z.infer<typeof dbEnvSchema> | undefined;

export function getDbEnv() {
  if (!cached) cached = parseEnv(dbEnvSchema, "db/postgres");
  return cached;
}
