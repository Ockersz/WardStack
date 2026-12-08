import type { TenantScope } from "@/tenancy/scope";
import type { PolicyCondition, PolicyEffect, SubjectAttributes } from "./evaluator";

export type { PolicyCondition, PolicyEffect, SubjectAttributes };

export interface PolicyRecord {
  id: string;
  /** Unique within a scope. */
  name: string;
  description: string | null;
  effect: PolicyEffect;
  /** "*" or permission slugs. */
  actions: "*" | string[];
  conditions: PolicyCondition[];
  isActive: boolean;
  /** Locked policies (the super-role policy) cannot be edited, deactivated or deleted. */
  locked: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type NewPolicy = Omit<PolicyRecord, "id" | "createdAt" | "updatedAt">;
export type PolicyPatch = Partial<Omit<NewPolicy, "name">>;

/**
 * Storage the ABAC model needs. Each DB adapter that supports ABAC implements
 * this in templates/auth/abac/with/db-<id>/ (generated to src/server/authz/store.ts).
 *
 * Policies and subject attributes belong to a scope (an organization in
 * multi-tenant projects). Every method must fail closed on a missing scope,
 * and treat a malformed id as "not found".
 */
export interface AbacStore {
  /** Oldest first. */
  listPolicies(scope: TenantScope): Promise<PolicyRecord[]>;
  findPolicy(scope: TenantScope, id: string): Promise<PolicyRecord | null>;
  createPolicy(scope: TenantScope, policy: NewPolicy): Promise<PolicyRecord>;
  updatePolicy(scope: TenantScope, id: string, patch: PolicyPatch): Promise<PolicyRecord | null>;
  /** True if a policy was deleted. */
  deletePolicy(scope: TenantScope, id: string): Promise<boolean>;
  /** null when the user has no attributes in this scope. */
  getSubject(scope: TenantScope, userId: string): Promise<SubjectAttributes | null>;
  /** Upsert: missing fields keep their current value (or the default for a new subject). */
  setSubject(scope: TenantScope, userId: string, patch: Partial<SubjectAttributes>): Promise<void>;
}

/** Attributes of a user who has none stored yet. */
export const DEFAULT_SUBJECT: Readonly<SubjectAttributes> = { roles: [], department: "", clearanceLevel: 1, attributes: {} };
