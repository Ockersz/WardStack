/** Contract entry point for the auth adapter. Everything else imports from "@/server/authz". */
import { store } from "@/server/db";
import type { NavItemDefinition } from "@/wardstack/contracts";
import { createAbacModel, createPolicyService, createSubjectAttributeService } from "./model";
import { abacStore } from "./store";

export { ABAC_DEPARTMENTS, CLEARANCE_LEVELS, parseConditionValue, parseSubjectInput } from "./model";
export { CONDITION_FIELDS, CONDITION_OPS, describeConditions } from "./evaluator";

export const authz = createAbacModel(abacStore);
/** Policy Manager (/admin/policies). */
export const policyService = createPolicyService(abacStore, store.audit);
/** Per-user ABAC attributes (department, clearance level, ...), edited on /admin/users/[id]. */
export const subjectAttributes = createSubjectAttributeService(abacStore, store.members, store.audit);

/** Admin pages this auth model adds to the sidebar. */
export const authzNavItems: NavItemDefinition[] = [
  { href: "/admin/users", label: "Users", permission: "users:view" },
  { href: "/admin/policies", label: "Policies", permission: "roles:manage" },
];
