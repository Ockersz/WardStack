/**
 * npm start -> production server for the output of `npm run build`.
 *
 * - Loads .env (variables already set in the environment win), like `next start`.
 * - Always runs with NODE_ENV=production: the session cookie becomes
 *   `__Host-ws_session` + Secure, and the dev quick login is refused.
 * - Serves dist/client (hashed assets) and hands every other request to the
 *   TanStack Start server. Security headers are added to every response,
 *   including static files.
 * - Listens on PORT (default 3000).
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serve } from "srvx";
import { staticMiddleware } from "srvx/static";

const root = fileURLToPath(new URL("..", import.meta.url));
const envFile = new URL("../.env", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(fileURLToPath(envFile));
process.env.NODE_ENV = "production";

// The build names the server bundle after src/server-entry.ts.
const serverEntry = new URL("../dist/server/server-entry.mjs", import.meta.url);
if (!existsSync(serverEntry)) {
  console.error("No build found. Run `npm run build` first.");
  process.exit(1);
}
// Importing the server entry validates the environment (src/server-entry.ts): a bad .env fails here, at boot.
const { default: app } = await import(serverEntry.href);

const securityHeaders = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

/** Adds the security headers to a response (copying it if its headers are immutable). */
function withSecurityHeaders(response) {
  try {
    for (const [key, value] of Object.entries(securityHeaders)) response.headers.set(key, value);
    return response;
  } catch {
    const copy = new Response(response.body, response);
    for (const [key, value] of Object.entries(securityHeaders)) copy.headers.set(key, value);
    return copy;
  }
}

serve({
  port: Number(process.env.PORT) || 3000,
  middleware: [
    async (_request, next) => withSecurityHeaders(await next()),
    staticMiddleware({ dir: `${root}dist/client` }),
  ],
  fetch: (request) => app.fetch(request),
});
