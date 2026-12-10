/**
 * Every type of record that has a visibility rule. Pure TypeScript: no framework, DB or UI.
 *
 * Permissions say what an actor may do; the auth model's visibility rule
 * (`canView`, `visibilityFilter`) says on which records. Each auth model reads
 * the rule for a record's type from here, so adding a resource never changes
 * an auth model.
 */
import type { PermissionSlug } from "./permissions";
import { resourceRecordTypes } from "../resources/visibility";

export interface RecordTypeRule {
  /** As in `ResourceRef.type`, the audit resource type and ReBAC tuples (`<type>:<id>#shared_with@...`). */
  readonly type: string;
  /**
   * Records are assigned to one person. Without `viewAll`, an actor sees the
   * records assigned to them (ReBAC adds team leads and shares). Without an
   * assignee, everyone allowed to view the resource sees every record in the scope.
   */
  readonly assignee: boolean;
  /** Shows every record of this type, whoever it is assigned to (assignee types only). */
  readonly viewAll?: PermissionSlug;
}

export const recordTypes = [
  { type: "job", assignee: true, viewAll: "jobs:view_all" },
  ...resourceRecordTypes,
] as const satisfies readonly RecordTypeRule[];

export type RecordType = (typeof recordTypes)[number]["type"];

/** The rule for a type, or undefined for an unknown one: callers must fail closed. */
export function recordTypeRule(type: string): RecordTypeRule | undefined {
  return (recordTypes as readonly RecordTypeRule[]).find((r) => r.type === type);
}
