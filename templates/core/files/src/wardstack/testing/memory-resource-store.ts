import { scopeKey } from "../../tenancy/scope";
import type { ResourceRecordBase, ResourceStore } from "../resource-store";

/**
 * In-memory ResourceStore for unit tests of generated resources, and the
 * smallest reference implementation of the contract. Records are keyed by
 * `scopeKey(scope)`, which throws on a missing scope (fail closed), and the
 * visibility filter behaves exactly like the database stores.
 */
export function createMemoryResourceStore<
  R extends ResourceRecordBase & { assigneeId?: string | null },
  New extends object,
  Patch extends object,
>(): ResourceStore<R, New, Patch> {
  const rows: { scope: string; record: R }[] = [];
  let seq = 0;
  const find = (scope: string, id: string) => rows.find((r) => r.scope === scope && r.record.id === id);
  const defined = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

  return {
    async list(scope, visibility) {
      const key = scopeKey(scope);
      const mine = rows.filter((r) => r.scope === key).map((r) => r.record);
      const newestFirst = (a: R, b: R) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id);
      if ("all" in visibility) return mine.sort(newestFirst);
      const assignees = visibility.assigneeIds ?? [];
      const ids = visibility.ids ?? [];
      if (assignees.length === 0 && ids.length === 0) return [];
      return mine
        .filter((r) => (r.assigneeId != null && assignees.includes(r.assigneeId)) || ids.includes(r.id))
        .sort(newestFirst);
    },
    async findById(scope, id) {
      return find(scopeKey(scope), id)?.record ?? null;
    },
    async create(scope, input) {
      const now = new Date();
      const record = { ...input, id: `rec-${String(++seq).padStart(4, "0")}`, createdAt: now, updatedAt: now } as unknown as R;
      rows.push({ scope: scopeKey(scope), record });
      return record;
    },
    async update(scope, id, patch) {
      const row = find(scopeKey(scope), id);
      if (!row) return null;
      row.record = { ...row.record, ...defined(patch), updatedAt: new Date() };
      return row.record;
    },
    async delete(scope, id) {
      const key = scopeKey(scope);
      const i = rows.findIndex((r) => r.scope === key && r.record.id === id);
      if (i === -1) return false;
      rows.splice(i, 1);
      return true;
    },
  };
}
