import { z } from "zod";
import type { PermissionSlug } from "./permissions";
import { ValidationError } from "./errors";

/**
 * Service Jobs: the reference module that shows form- and field-level permissions.
 * Copy this pattern (schema + fieldPermissions + service) for your own modules.
 */

/** Fields that need more than the form's default permission. */
export const jobFieldPermissions = {
  priceCents: "jobs:edit_pricing",
} as const satisfies Record<string, PermissionSlug>;

const required = (max: number) => z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .transform((v) => (v === "" ? null : v))
    .nullable();

const jobFields = {
  title: required(200),
  customerName: required(200),
  address: required(500),
  scheduledFor: z.coerce.date({ error: "Invalid date" }).nullable(),
  priceCents: z
    .number({ error: "Enter a price like 120.00" })
    .int()
    .min(0, "Price cannot be negative")
    .max(100_000_000, "Price is too large")
    .nullable(),
  assigneeId: z.string().min(1).nullable(),
  notes: optionalText(5000),
};

const createJobSchema = z.strictObject({
  title: jobFields.title,
  customerName: jobFields.customerName,
  address: jobFields.address,
  scheduledFor: jobFields.scheduledFor.optional(),
  priceCents: jobFields.priceCents.optional(),
  assigneeId: jobFields.assigneeId.optional(),
  notes: jobFields.notes.optional(),
});

const updateJobSchema = createJobSchema.partial();

export type CreateJobInput = z.infer<typeof createJobSchema>;
export type UpdateJobInput = z.infer<typeof updateJobSchema>;

function toValidationError(error: z.ZodError): ValidationError {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? String(issue.path[0]) : "_form";
    fieldErrors[key] ??= issue.message;
  }
  return new ValidationError(fieldErrors);
}

export function parseCreateJob(raw: unknown): CreateJobInput {
  const r = createJobSchema.safeParse(raw);
  if (!r.success) throw toValidationError(r.error);
  return r.data;
}

export function parseUpdateJob(raw: unknown): UpdateJobInput {
  const r = updateJobSchema.safeParse(raw);
  if (!r.success) throw toValidationError(r.error);
  return r.data;
}

/**
 * Converts submitted form values to service input. A field missing from the form
 * (e.g. a disabled input, which browsers never submit) stays `undefined`, so the
 * service does not treat it as a change.
 */
export function jobFormToInput(form: { has(key: string): boolean; get(key: string): unknown }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const text = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
  for (const key of ["title", "customerName", "address", "notes"]) {
    if (form.has(key)) out[key] = text(key);
  }
  if (form.has("scheduledFor")) out.scheduledFor = text("scheduledFor") || null;
  if (form.has("assigneeId")) out.assigneeId = text("assigneeId") || null;
  if (form.has("price")) {
    const raw = text("price").trim().replace(/[$,\s]/g, "");
    out.priceCents = raw === "" ? null : /^\d+(\.\d{1,2})?$/.test(raw) ? Math.round(Number(raw) * 100) : Number.NaN;
  }
  return out;
}

export function formatPrice(cents: number | null): string {
  if (cents === null) return "—";
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** For <input type="number" step="0.01">. */
export function priceInputValue(cents: number | null): string {
  return cents === null ? "" : (cents / 100).toFixed(2);
}

/** For <input type="datetime-local"> (server local time). */
export function dateTimeInputValue(d: Date | null): string {
  if (!d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateTime(d: Date | null): string {
  if (!d) return "—";
  return d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}
