import { isWardstackError, TooManyRequestsError, ValidationError, WardstackError } from "@/wardstack/errors";

/** Maps service errors to JSON responses for server routes (src/routes/api). */
export function errorResponse(error: unknown): Response {
  if (isWardstackError(error)) {
    return Response.json(
      {
        error: error.message,
        ...(error instanceof ValidationError ? { fieldErrors: error.fieldErrors } : {}),
        ...("permission" in error && error.permission ? { permission: error.permission } : {}),
        ...(error instanceof TooManyRequestsError ? { retryAfterSeconds: error.retryAfterSeconds } : {}),
      },
      {
        status: error.status,
        headers: error instanceof TooManyRequestsError ? { "Retry-After": String(error.retryAfterSeconds) } : undefined,
      },
    );
  }
  console.error(error);
  return Response.json({ error: "Something went wrong." }, { status: 500 });
}

/** Wraps a server route handler so thrown service errors become proper status codes. */
export function api<Ctx>(handler: (ctx: Ctx) => Promise<unknown>) {
  return async (ctx: Ctx): Promise<Response> => {
    try {
      const result = await handler(ctx);
      return result instanceof Response ? result : Response.json(result);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Reads a JSON body. Requiring application/json also blocks simple cross-site form posts. */
export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw new WardstackError(415, "Send a JSON body with Content-Type: application/json.");
  }
  try {
    return await request.json();
  } catch {
    throw new ValidationError({ _form: "Malformed JSON." });
  }
}
