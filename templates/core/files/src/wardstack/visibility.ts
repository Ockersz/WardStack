/**
 * Record visibility for auth models without relationships (RBAC, ABAC).
 * Pure TypeScript: no framework, DB or UI.
 *
 * The rule: with `jobs:view_all` every job is visible; otherwise only the jobs
 * assigned to the actor. ReBAC replaces this with relationship paths.
 */
import type { AuthModel, ResourceRef, TenantScope, VisibilityActor, VisibilityFilter } from "./contracts";

export const assigneeVisibility = {
  async canView(_scope: TenantScope, actor: VisibilityActor, ref: ResourceRef): Promise<boolean> {
    return actor.capabilities.has("jobs:view_all") || ref.assigneeId === actor.userId;
  },
  async visibilityFilter(_scope: TenantScope, actor: VisibilityActor, _type: ResourceRef["type"]): Promise<VisibilityFilter> {
    return actor.capabilities.has("jobs:view_all") ? { all: true } : { assigneeIds: [actor.userId] };
  },
} satisfies Pick<AuthModel, "canView" | "visibilityFilter">;
