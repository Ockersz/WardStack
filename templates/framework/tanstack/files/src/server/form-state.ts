import { isWardstackError, TooManyRequestsError, ValidationError } from "@/wardstack/errors";

/** State returned by form server functions to forms (via useFormAction). */
export interface FormState {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string>;
  /** Set on 429 (e.g. too many failed logins): seconds until the client may try again. */
  retryAfterSeconds?: number;
  /** What the user typed, so a failed submit does not wipe the form. */
  values?: Record<string, string>;
  /** Where the browser goes after a successful submit (a same-site path chosen on the server). */
  redirectTo?: string;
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

/** Server function input validator for form posts: only FormData is accepted. */
export function expectFormData(input: unknown): FormData {
  if (!(input instanceof FormData)) throw new ValidationError({ _form: "Expected form data." });
  return input;
}

/** Only same-site relative paths, so ?next= cannot redirect to another site. */
export function safeNext(value: FormDataEntryValue | null | undefined): string {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/jobs";
}

function formValues(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === "string" && !k.startsWith("$") && k !== "password") out[k] = v;
  }
  return out;
}
