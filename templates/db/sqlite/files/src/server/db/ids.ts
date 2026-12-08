/**
 * Ids are random UUIDs stored as text. SQLite would simply find nothing for a
 * malformed id; we still reject it up front so every adapter behaves the same
 * (null / 404, never a query with garbage input).
 */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
