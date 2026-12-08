/** Runs once when the server boots: fail fast if any required env var is missing. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getEnv } = await import("./wardstack/env");
    const { getDbEnv } = await import("./server/db");
    getEnv();
    getDbEnv();
  }
}
