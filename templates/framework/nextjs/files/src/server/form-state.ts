import { isWardstackError, TooManyRequestsError, ValidationError } from "@/wardstack/errors";

/** State returned by server actions to forms (via useActionState). */
export interface FormState {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string>;
  /** Set on 429 (e.g. too many failed logins): seconds until the client may try again. */
  retryAfterSeconds?: number;
  /** What the user typed, so a failed submit does not wipe the form. */
  values?: Record<string, string>;
}

export function toFormState(error: unknown, formData?: FormData): FormState {
  const values = formData ? formValues(formData) : undefined;
  if (isWardstackError(error)) {
    return {
      error: error.message,
      fieldErrors: error instanceof ValidationError ? error.fieldErrors : undefined,
      retryAfterSeconds: error instanceof TooManyRequestsError ? error.retryAfterSeconds : undefined,
      values,
    };
  }
  console.error(error);
  return { error: "Something went wrong. Please try again.", values };
}

function formValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === "string" && !k.startsWith("$") && k !== "password") out[k] = v;
  }
  return out;
}
