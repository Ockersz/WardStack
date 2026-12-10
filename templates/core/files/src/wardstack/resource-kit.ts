/**
 * Building blocks for resources added with `npx create-wardstack add resource`.
 * Pure TypeScript: no framework, DB or UI.
 *
 * Each field type has one schema, one form parser and one display rule, so
 * every generated resource validates, parses and shows its fields the same way.
 * A generated resource declares its fields with these; change a rule here and
 * every resource follows.
 */
import { z } from "zod";
import { ValidationError } from "./errors";

/** Field types the generator offers (see docs/design/resource-generator.md). */
export type FieldType = "text" | "longtext" | "number" | "money" | "date" | "boolean";

/** How a form value is read: a field type, the status select or the assignee select. */
export type FormFieldKind = FieldType | "status" | "assignee";

const TEXT_MAX = 200;
const LONGTEXT_MAX = 5000;
// Fits a 32-bit integer column (Postgres `integer`).
const NUMBER_MAX = 2_000_000_000;
const MONEY_MAX_CENTS = 100_000_000;

const requiredText = (max: number) => z.string().trim().min(1, "Required").max(max, `At most ${max} characters`);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .transform((v) => (v === "" ? null : v))
    .nullable();
const wholeNumber = () =>
  z
    .number({ error: "Enter a whole number" })
    .int("Enter a whole number")
    .min(-NUMBER_MAX, "Number is too small")
    .max(NUMBER_MAX, "Number is too large");
const cents = () =>
  z
    .number({ error: "Enter an amount like 120.00" })
    .int("Enter an amount like 120.00")
    .min(0, "Amount cannot be negative")
    .max(MONEY_MAX_CENTS, "Amount is too large");
const calendarDate = () => z.coerce.date({ error: "Enter a date" });

/**
 * Zod schemas per field type. Required fields reject empty input; the
 * `optional*` variants store null for an empty value. Use them inside
 * `z.strictObject`, so unknown fields are rejected.
 */
export const fields = {
  text: () => requiredText(TEXT_MAX),
  optionalText: () => optionalText(TEXT_MAX),
  longtext: () => requiredText(LONGTEXT_MAX),
  optionalLongtext: () => optionalText(LONGTEXT_MAX),
  number: wholeNumber,
  optionalNumber: () => wholeNumber().nullable(),
  /** Whole cents (the form takes 120.00). */
  money: cents,
  optionalMoney: () => cents().nullable(),
  /** A calendar date, stored as UTC midnight. */
  date: calendarDate,
  optionalDate: () => calendarDate().nullable(),
  boolean: () => z.boolean({ error: "Choose yes or no" }),
  status: <const V extends readonly [string, ...string[]]>(values: V) => z.enum(values, { error: "Choose a status" }),
  /** A member id; the service checks the person is an active member of the scope. */
  assignee: () => z.string().min(1).nullable(),
};

function toValidationError(error: z.ZodError): ValidationError {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? String(issue.path[0]) : "_form";
    fieldErrors[key] ??= issue.message;
  }
  return new ValidationError(fieldErrors);
}

/** Parses input with a schema, or throws a ValidationError (400) with one message per field. */
export function parseInput<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const r = schema.safeParse(raw);
  if (!r.success) throw toValidationError(r.error);
  return r.data;
}

/**
 * Converts submitted form values to service input. A field missing from the
 * form (a disabled input, which browsers never submit) stays out of the
 * result, so the service does not treat it as a change. Values the schema will
 * reject (letters in a number) become NaN rather than being dropped.
 */
export function formToInput(
  form: { has(key: string): boolean; get(key: string): unknown; getAll(key: string): unknown[] },
  spec: Record<string, FormFieldKind>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const text = (k: string) => (typeof form.get(k) === "string" ? (form.get(k) as string) : "");
  for (const [key, kind] of Object.entries(spec)) {
    if (!form.has(key)) continue;
    const raw = text(key);
    switch (kind) {
      case "text":
      case "longtext":
      case "status":
        out[key] = raw;
        break;
      case "assignee":
        out[key] = raw || null;
        break;
      case "number": {
        const v = raw.trim().replace(/[,\s]/g, "");
        out[key] = v === "" ? null : /^-?\d+$/.test(v) ? Number(v) : Number.NaN;
        break;
      }
      case "money": {
        const v = raw.trim().replace(/[$,\s]/g, "");
        out[key] = v === "" ? null : /^\d+(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : Number.NaN;
        break;
      }
      case "date":
        out[key] = raw.trim() === "" ? null : raw.trim();
        break;
      case "boolean":
        // The form sends a hidden "false" and, when ticked, the checkbox's "true".
        out[key] = form.getAll(key).includes("true");
        break;
    }
  }
  return out;
}

const money = (c: number) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

/** Text for lists and detail pages. */
export function displayValue(kind: FormFieldKind, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  switch (kind) {
    case "number":
      return typeof value === "number" ? value.toLocaleString("en-US") : "—";
    case "money":
      return typeof value === "number" ? money(value) : "—";
    case "date":
      return value instanceof Date ? value.toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" }) : "—";
    case "boolean":
      return value === true ? "Yes" : "No";
    default:
      return String(value);
  }
}

/** The `defaultValue` of a form input. */
export function inputValue(kind: FormFieldKind, value: unknown): string {
  if (value === null || value === undefined) return "";
  switch (kind) {
    case "money":
      return typeof value === "number" ? (value / 100).toFixed(2) : "";
    case "date":
      return value instanceof Date ? isoDate(value) : "";
    case "boolean":
      return value === true ? "true" : "false";
    default:
      return String(value);
  }
}

/** "draft" -> "Draft", "in_review" -> "In review". */
export function statusLabel(status: string): string {
  const words = status.replace(/[_-]+/g, " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
