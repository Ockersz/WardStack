import { createCsrfMiddleware, createMiddleware, createStart } from "@tanstack/react-start";
import { setResponseHeaders } from "@tanstack/react-start/server";

/** Sent on every page, server function and API response (scripts/serve.mjs adds them to static files too). */
const securityHeaders = createMiddleware().server(({ next }) => {
  setResponseHeaders(
    new Headers({
      "X-Frame-Options": "DENY",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    }),
  );
  return next();
});

/**
 * Server functions are public HTTP endpoints: refuse cross-site calls. (Start
 * installs this by default only when there is no src/start.ts.) The session
 * cookie is also SameSite=Strict, and API routes require a JSON body.
 */
const csrf = createCsrfMiddleware({ filter: (ctx) => ctx.handlerType === "serverFn" });

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeaders, csrf],
}));
