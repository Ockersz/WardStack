import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Unit tests run without a database: they use src/wardstack/testing/memory-store.ts. */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    setupFiles: ["src/wardstack/testing/fast-hashing.ts"],
    env: { JWT_SECRET: "unit-test-secret-unit-test-secret-1234", NODE_ENV: "test" },
  },
});
