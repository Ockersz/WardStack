/**
 * Record visibility for auth models without relationships (RBAC, ABAC).
 * Pure TypeScript: no framework, DB or UI.
 *
 * The rule comes from the record type (src/wardstack/record-types.ts):
 * - assignee types: with the type's `viewAll` permission every record is
 *   visible, otherwise only the records assigned to the actor (jobs: `jobs:view_all`);
 * - other types: every record in the scope (the service already checked the
 *   permission to view the resource);
 * - an unknown type: nothing (fail closed).
 * ReBAC applies the same rule and adds relationship paths.
 */
import type { AuthModel, ResourceRef, TenantScope, VisibilityActor, VisibilityFilter } from "./contracts";
import { recordTypeRule, type RecordTypeRule } from "./record-types";

type RuleLookup = (type: string) => RecordTypeRule | undefined;

/** `rules` is replaceable for tests; the app uses the registry. */
export function createAssigneeVisibility(rules: RuleLookup = recordTypeRule) {
  return {
    async canView(_scope: TenantScope, actor: VisibilityActor, ref: ResourceRef): Promise<boolean> {
      const rule = rules(ref.type);
      if (!rule) return false;
      if (!rule.assignee) return true;
      if (rule.viewAll && actor.capabilities.has(rule.viewAll)) return true;
      return ref.assigneeId !== null && ref.assigneeId === actor.userId;
    },
    async visibilityFilter(_scope: TenantScope, actor: VisibilityActor, type: ResourceRef["type"]): Promise<VisibilityFilter> {
      const rule = rules(type);
      if (!rule) return {}; // no criteria: matches nothing
      if (!rule.assignee) return { all: true };
      if (rule.viewAll && actor.capabilities.has(rule.viewAll)) return { all: true };
      return { assigneeIds: [actor.userId] };
    },
  } satisfies Pick<AuthModel, "canView" | "visibilityFilter">;
}

export const assigneeVisibility = createAssigneeVisibility();
