/** Typed errors the services throw. Framework adapters map them to HTTP status codes. */
export class WardstackError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = new.target.name;
  }
}

/** 401: not logged in, or the session is invalid. */
export class UnauthorizedError extends WardstackError {
  constructor(message = "You need to log in.") {
    super(401, message);
  }
}

/** 403: logged in, but missing a permission. */
export class ForbiddenError extends WardstackError {
  readonly permission?: string;
  constructor(permission?: string, message?: string) {
    super(403, message ?? (permission ? `Missing permission: ${permission}` : "You do not have access."));
    this.permission = permission;
  }
}

/** 404: not found, or not visible to this user (we never reveal which). */
export class NotFoundError extends WardstackError {
  constructor(message = "Not found.") {
    super(404, message);
  }
}

/** 409: the request conflicts with the current state (e.g. approving a job twice). */
export class ConflictError extends WardstackError {
  constructor(message: string) {
    super(409, message);
  }
}

/** 400: invalid input. `fieldErrors` maps field name to a message. */
export class ValidationError extends WardstackError {
  readonly fieldErrors: Record<string, string>;
  constructor(fieldErrors: Record<string, string>, message = "Please fix the highlighted fields.") {
    super(400, message);
    this.fieldErrors = fieldErrors;
  }
}

/** 403: tenant-owned data was accessed without a valid organization scope (fail closed). */
/** 429: too many attempts (e.g. failed logins). Clients should wait `retryAfterSeconds`. */
export class TooManyRequestsError extends WardstackError {
  readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number, message?: string) {
    const minutes = Math.ceil(retryAfterSeconds / 60);
    super(429, message ?? `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class TenantScopeError extends WardstackError {
  constructor(message = "No active organization.") {
    super(403, message);
  }
}

export function isWardstackError(e: unknown): e is WardstackError {
  return e instanceof WardstackError;
}
