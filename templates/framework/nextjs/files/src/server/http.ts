import { NextResponse } from "next/server";
import { isWardstackError, TooManyRequestsError, ValidationError, WardstackError } from "@/wardstack/errors";

/** Maps service errors to JSON responses for API routes. */
export function errorResponse(error: unknown): NextResponse {
  if (isWardstackError(error)) {
    return NextResponse.json(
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
  return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
}

/** Wraps a route handler so thrown service errors become proper status codes. */
export function api<Args extends unknown[]>(handler: (...args: Args) => Promise<unknown>) {
  return async (...args: Args): Promise<Response> => {
    try {
      const result = await handler(...args);
      return result instanceof Response ? result : NextResponse.json(result);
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
