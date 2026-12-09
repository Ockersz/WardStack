import { notFound, redirect } from "@tanstack/react-router";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "@/wardstack/errors";

/**
 * Wraps a page loader's server code: service errors become router outcomes.
 * NotFoundError -> the 404 page (records of another organization included),
 * ForbiddenError -> /forbidden, UnauthorizedError -> /login.
 */
export async function pageData<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof NotFoundError) throw notFound();
    if (error instanceof ForbiddenError) throw redirect({ to: "/forbidden" });
    if (error instanceof UnauthorizedError) throw redirect({ to: "/login" });
    throw error;
  }
}
