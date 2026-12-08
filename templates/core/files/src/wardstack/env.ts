import { z } from "zod";

/**
 * Core environment variables. Adapters validate their own variables
 * (e.g. the DB adapter checks DATABASE_URL). The framework adapter calls
 * every validator at server boot so a missing secret fails fast.
 */
const coreEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  SESSION_TTL_HOURS: z.coerce.number().int().positive().max(24 * 30).default(8),
  SEED_DEMO: z
    .enum(["true", "false", ""])
    .default("false")
    .transform((v) => v === "true"),
  ADMIN_EMAIL: z.union([z.literal(""), z.email()]).optional(),
  ADMIN_PASSWORD: z.union([z.literal(""), z.string().min(8, "ADMIN_PASSWORD must be at least 8 characters")]).optional(),
  /** Multi-tenant only: organization the ADMIN_EMAIL user is created in. */
  ADMIN_ORGANIZATION: z.string().trim().max(100).optional(),
});

export type CoreEnv = z.infer<typeof coreEnvSchema>;

let cached: CoreEnv | undefined;

/** Validates on first call and caches. Throws a readable error listing every problem. */
export function getEnv(): CoreEnv {
  if (!cached) cached = parseEnv(coreEnvSchema, "core");
  return cached;
}

export function parseEnv<T extends z.ZodType>(schema: T, layer: string): z.infer<T> {
  const result = schema.safeParse(process.env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join(".") || "(env)"}: ${i.message}`);
    throw new Error(`Invalid environment (${layer}):\n${lines.join("\n")}\nCopy .env.example to .env and fill it in.`);
  }
  return result.data;
}
