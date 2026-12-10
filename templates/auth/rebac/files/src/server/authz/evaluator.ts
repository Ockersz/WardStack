/**
 * ReBAC decision logic. Pure TypeScript with no imports: give it relationship
 * tuples, get a decision. The model (model.ts) loads the tuples; this file never
 * reads storage.
 *
 * Relationships are tuples: object, relation, subject.
 *
 *   organization:self#MANAGER@user:<id>      a role in the organization (the scope)
 *   team:<id>#lead@user:<id>                 team leadership (a lead is also a member)
 *   team:<id>#member@user:<id>               team membership
 *   job:<id>#shared_with@team:<id>#member    a job shared with everyone on a team
 *   job:<id>#shared_with@user:<id>           a job shared with one person
 *   permission:<slug>#granted@role:<ROLE>#member   what a role may do (the Role Matrix)
 *
 * `job#assignee` is not a tuple: it is the job's `assignee_id` column, passed in
 * by the service, so there is one source of truth.
 *
 * Who can see a job (besides holders of jobs:view_all):
 *   - its assignee;
 *   - the lead of any team its assignee belongs to;
 *   - anyone it is shared with, directly or through a team.
 *
 * Rules: default deny; there are no deny tuples; teams contain people, never
 * other teams, so evaluation is a fixed number of lookups with no recursion.
 * Malformed tuples (wrong subject type, unknown relation) grant nothing.
 */

export interface RelationTuple {
  objectType: string;
  objectId: string;
  relation: string;
  subjectType: string;
  subjectId: string;
  /** "" for a direct subject (a user); "member" for "every member of this team". */
  subjectRelation: string;
}

/** The organization object: tuples are already scoped, so it needs no real id. */
export const ORGANIZATION_ID = "self";
export const TEAM_RELATIONS = ["lead", "member"] as const;
export type TeamRelation = (typeof TEAM_RELATIONS)[number];

const isUserSubject = (t: RelationTuple) => t.subjectType === "user" && t.subjectRelation === "" && t.subjectId !== "";

/** A role tuple of this user: organization:self#<ROLE>@user:<userId>. */
export function isRoleTuple(t: RelationTuple, userId?: string): boolean {
  return t.objectType === "organization" && t.objectId === ORGANIZATION_ID && isUserSubject(t) && (userId === undefined || t.subjectId === userId);
}

/** A team membership tuple (lead or member) of a user. */
export function isTeamTuple(t: RelationTuple): t is RelationTuple & { relation: TeamRelation } {
  return t.objectType === "team" && t.objectId !== "" && (TEAM_RELATIONS as readonly string[]).includes(t.relation) && isUserSubject(t);
}

/** The user's roles in the scope: only names in `knownRoles` count. Sorted, unique. */
export function organizationRoles(userId: string, tuples: RelationTuple[], knownRoles: readonly string[]): string[] {
  const roles = tuples.filter((t) => isRoleTuple(t, userId) && knownRoles.includes(t.relation)).map((t) => t.relation);
  return [...new Set(roles)].sort();
}

/** A Role Matrix grant: permission:<slug>#granted@role:<ROLE>#member. */
export function isGrantTuple(t: RelationTuple): boolean {
  return t.objectType === "permission" && t.relation === "granted" && t.subjectType === "role" && t.subjectRelation === "member" && t.objectId !== "" && t.subjectId !== "";
}

/** role -> granted slugs (as stored; the caller drops slugs it does not know). Only well-formed grant tuples count. */
export function roleGrants(tuples: RelationTuple[], roles: readonly string[]): Record<string, string[]> {
  const out: Record<string, string[]> = Object.fromEntries(roles.map((r) => [r, [] as string[]]));
  for (const t of tuples) if (isGrantTuple(t) && roles.includes(t.subjectId)) out[t.subjectId]!.push(t.objectId);
  for (const r of roles) out[r] = [...new Set(out[r])].sort();
  return out;
}

/** Teams the user leads, and every team they belong to (leads included). */
export function teamsOf(userId: string, tuples: RelationTuple[]): { leads: string[]; memberOf: string[] } {
  const mine = tuples.filter((t) => isTeamTuple(t) && t.subjectId === userId);
  const leads = [...new Set(mine.filter((t) => t.relation === "lead").map((t) => t.objectId))].sort();
  const memberOf = [...new Set(mine.map((t) => t.objectId))].sort();
  return { leads, memberOf };
}

export interface RecordAccess {
  /** People whose assigned records the user can see (always includes the user). */
  assigneeIds: string[];
  /** Records of the type shared with the user, directly or through a team. */
  recordIds: string[];
}

/**
 * What the user can see of one record type (`job`, or a type added with `create-wardstack add`).
 * - `own`: every tuple whose subject is the user;
 * - `ledTeams`: the membership tuples of the teams the user leads;
 * - `teamShares`: records shared with the teams the user belongs to.
 * Tuples that do not fit, including shares of another type, are ignored, so a
 * stray row cannot widen access.
 */
export function recordAccess(
  userId: string,
  objectType: string,
  input: { own: RelationTuple[]; ledTeams: RelationTuple[]; teamShares: RelationTuple[] },
): RecordAccess {
  const { leads, memberOf } = teamsOf(userId, input.own);
  const assignees = new Set([userId]);
  for (const t of input.ledTeams) if (isTeamTuple(t) && leads.includes(t.objectId)) assignees.add(t.subjectId);

  const shared = new Set<string>();
  const isShare = (t: RelationTuple) => objectType !== "" && t.objectType === objectType && t.relation === "shared_with" && t.objectId !== "";
  for (const t of input.own) {
    if (isShare(t) && isUserSubject(t) && t.subjectId === userId) shared.add(t.objectId);
  }
  for (const t of input.teamShares) {
    const viaTeam = t.subjectType === "team" && t.subjectRelation === "member" && memberOf.includes(t.subjectId);
    if (isShare(t) && viaTeam) shared.add(t.objectId);
  }
  return { assigneeIds: [...assignees].sort(), recordIds: [...shared].sort() };
}

/** Is this record visible with this access? */
export function canSeeRecord(access: RecordAccess, record: { id: string; assigneeId: string | null }): boolean {
  return (record.assigneeId !== null && access.assigneeIds.includes(record.assigneeId)) || access.recordIds.includes(record.id);
}
