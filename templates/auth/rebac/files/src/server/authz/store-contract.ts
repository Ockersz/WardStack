import type { TenantScope } from "@/tenancy/scope";
import type { RelationTuple } from "./evaluator";

export type { RelationTuple };

export interface TeamRecord {
  id: string;
  /** Unique within a scope. */
  name: string;
  createdAt: Date;
}

/**
 * Selects tuples. Every given field must match. An empty `objectIds` or
 * `subjectIds` list matches NOTHING (never "any").
 */
export interface TupleFilter {
  objectType?: string;
  objectIds?: string[];
  relation?: string;
  subjectType?: string;
  subjectIds?: string[];
}

/**
 * Storage the ReBAC model needs. Each DB adapter that supports ReBAC implements
 * this in templates/auth/rebac/with/db-<id>/ (generated to src/server/authz/store.ts).
 *
 * Teams and tuples belong to a scope (an organization in multi-tenant projects).
 * Every method must fail closed on a missing scope, and treat a malformed team
 * id as "not found".
 */
export interface RebacStore {
  listTuples(scope: TenantScope, filter: TupleFilter): Promise<RelationTuple[]>;
  /** Removes, then adds, in one transaction. Adding a tuple that exists is a no-op. */
  writeTuples(scope: TenantScope, changes: { add?: RelationTuple[]; remove?: RelationTuple[] }): Promise<void>;
  /** By name. */
  listTeams(scope: TenantScope): Promise<TeamRecord[]>;
  findTeam(scope: TenantScope, id: string): Promise<TeamRecord | null>;
  findTeamByName(scope: TenantScope, name: string): Promise<TeamRecord | null>;
  /** Throws if the name is taken in this scope. */
  createTeam(scope: TenantScope, name: string): Promise<TeamRecord>;
  renameTeam(scope: TenantScope, id: string, name: string): Promise<TeamRecord | null>;
  /** Deletes the team and every tuple naming it (as object or subject). True if it existed. */
  deleteTeam(scope: TenantScope, id: string): Promise<boolean>;
}
