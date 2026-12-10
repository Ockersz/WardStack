# Design note: ReBAC auth adapter (`auth/rebac`)

Status: **accepted** (all five recommendations). Step 1 (the visibility contract) shipped; steps 2 and 3 (`auth/rebac` as beta, with pages for Next.js and TanStack) are implemented. AGENTS.md ("ReBAC adapter notes") describes what was built.
Audience: WardStack maintainers and agents working in this repository.

## Changes made during implementation

The sections below are the design as accepted. Building it changed these points:

- **`VisibilityFilter` takes `assigneeIds: string[]`, not one `assigneeId`.** A team lead sees the jobs of several people, which one assignee cannot express. Postgres, SQLite, the memory store and `assigneeVisibility` were changed together.
- **No `creator` relation.** The filter cannot express "created by" without another criterion, and RBAC does not grant it either. A job is visible to its assignee, the lead of the assignee's team, and everyone it is shared with.
- **No `schema.ts` and no depth limit.** Teams contain people, never teams, so the rules are fixed code in `evaluator.ts` and a check is at most three tuple queries. Nesting would need the bounded traversal in §6; it is left for version 2.
- **Role permissions are grant tuples, edited in a Role Matrix.** ReBAC cannot reuse RBAC's grant tables, so grants are tuples (`permission:<slug>#granted@role:<ROLE>#member`) seeded once per organization from `permissions.config.ts`, then owned by the matrix. The `roleMatrix` service has RBAC's interface, so the same pages serve both. (The first beta had no matrix; it was added before promotion.)
- **`subject_relation` is `""`, not `NULL`,** for a direct subject, because it is part of the primary key.
- **`AuthModel.seedDemo` (optional) was added** so the auth model can seed its own demo data (the team "Field crew"). RBAC and ABAC do not implement it.
- **Sharing a job needs to see it:** `teamService.shareJob` asks `canView` and returns 404 otherwise. The admin pages share with teams only; the evaluator also accepts a direct share with one user.
- **Users page:** the same as RBAC's (organization role only); teams are shown on `/admin/teams`, not on the Users page.
- **Lock-out:** nobody can change their own place in a team or delete a team they belong to.

## 1. What ReBAC adds

RBAC answers "what may this person do?" ABAC adds "...given who they are and when?" Neither can say **"which records"**, except through the one rule that is hard-coded in core today (`services/jobs.ts`): without `jobs:view_all`, you see only jobs assigned to you.

ReBAC (relationship-based access control, as in Google Zanzibar) decides access from relationships between people and records:

- Staff see jobs **assigned to them** (today's rule, now expressed as a relationship).
- A **team lead** sees and works on jobs assigned to members of their team.
- A job can be **shared** with a person or a whole team, who then see it.

The goal of the adapter is to make that rule configurable, not hard-coded, while keeping every page, `<Can>`, `requirePermission` and the services working the same way for RBAC and ABAC.

## 2. The model

Relationships are stored as tuples: **object, relation, subject**.

```text
organization:<scope>#manager@user:<id>       a person's role in the organization
team:<id>#lead@user:<id>                     team leadership
team:<id>#member@user:<id>                   team membership
job:<id>#shared_with@user:<id>               a job shared with one person
job:<id>#shared_with@team:<id>#member        a job shared with everyone on a team
```

Two relationships are **derived from existing columns**, never stored as tuples, so there is one source of truth and no core or DB change to write them:

- `job#assignee` = `jobs.assignee_id`
- `job#creator` = `jobs.created_by_id`

The schema (object types, relations and how they combine) is pure TypeScript in the adapter, `src/server/authz/schema.ts`, typed like `permissions.config.ts`:

```ts
// Sketch, not final syntax.
export const rebacSchema = {
  organization: {
    relations: { admin: ["user"], manager: ["user"], staff: ["user"] },
  },
  team: {
    relations: { lead: ["user"], member: ["user"] },
  },
  job: {
    relations: { shared_with: ["user", "team#member"] },
    // Who can see this job, besides people with jobs:view_all:
    viewer: ["assignee", "creator", "shared_with", "assignee->member_of->lead"],
  },
} as const;
```

`assignee->member_of->lead` reads: the lead of any team the assignee belongs to. The evaluator resolves this.

## 3. Fitting the existing `AuthModel`

**Organization-level permissions need no contract change.** In ReBAC, a person's capabilities are the permissions they hold on the **organization object**. Their roles are relations on it (`organization#manager`). `defaultRoles` from `permissions.config.ts` maps 1:1 onto those relations, and the `*` role keeps holding every permission.

So `getCapabilities`, `listRoles`, `getUserRoles`, `setUserRoles`, `sync` and `initializeScope` work as they do in RBAC. `<Can>`, the sidebar, `requirePermission` and `can()` are unchanged, and `buildActor` still loads capabilities once per request.

**Record-level checks do need a contract change.** That is the next section.

## 4. The contract change: record visibility

### Recommended: relationships decide *which records*, permissions decide *what you may do*

In version 1, an action on a job is allowed when **both** hold:

1. The actor has the permission in the organization (today's `assertCan`, unchanged), **and**
2. The actor can **see** the job: `jobs:view_all`, or a relationship path from the job's `viewer` rule.

This matches how the jobs service works today, where every action calls `service.get()` first and that call enforces visibility. Only the visibility rule moves out of core and into the auth model.

Contract additions in `contracts.ts`:

```ts
/** A record's facts the model may need. Passed in, so models never read the DataStore. */
export interface ResourceRef {
  type: "job";
  id: string;
  assigneeId: string | null;
  createdById: string;
}

/** Which records of one type a list may return. OR semantics. */
export type VisibilityFilter = { all: true } | { assigneeId?: string; ids?: string[] };

export interface AuthModel {
  // ...everything that exists today, unchanged...
  /** Can this user see this record? Called after the permission check. */
  canView(scope: TenantScope, actor: { userId: string; capabilities: ReadonlySet<PermissionSlug> }, ref: ResourceRef): Promise<boolean>;
  /** Filter for list queries of this resource type. */
  visibilityFilter(scope: TenantScope, actor: { userId: string; capabilities: ReadonlySet<PermissionSlug> }, type: ResourceRef["type"]): Promise<VisibilityFilter>;
}
```

- **RBAC and ABAC** use one shared core helper, `assigneeVisibility`. It returns `{ all: true }` with `jobs:view_all` and `{ assigneeId: userId }` otherwise. That is today's behaviour, so every existing test keeps passing unchanged.
- **ReBAC** returns `{ all: true }` with `jobs:view_all`. Otherwise it returns `{ assigneeId, ids }`, where `ids` are the jobs reachable through stored tuples.
- **`DataStore.jobs.list`** accepts `ids` next to `assigneeId`, with OR semantics. This changes Postgres, SQLite and `memory-store.ts` in the same change. Malformed ids are dropped by `isUuid`, as they are today.
- **`createJobsService(store, authz)`** takes the model. `get()` returns 404 (never 403) when `canView` is false, as it does today.

Pages do not change. A loader still decides with `can(actor, slug)`, because the actions you may take are still organization-level permissions.

### Alternatives considered

- **A. No contract change.** ReBAC would only replace roles with organization relations. That is RBAC with extra storage: it adds nothing users can see, so it is not worth shipping.
- **C. Per-record actions in version 1** (for example "editor of this job" without `jobs:edit`). This is the full ReBAC promise, but each job page would need the permissions for *that record* to decide which buttons to show. That changes the job pages in both framework adapters, the loader contract and `<Can>` usage. **Proposed for version 2**, once visibility has shipped. The `ResourceRef` shape above leaves room for it.

## 5. Storage: `RebacStore`

Defined in `auth/rebac/files/src/server/authz/store-contract.ts`. It is implemented in `auth/rebac/with/db-postgres/` and `auth/rebac/with/db-sqlite/`, like `RbacStore` and `AbacStore`.

Tables (all tenant-owned, built with `tenantColumns()` and `tenantKey(t)`):

| Table | Columns | Key |
|---|---|---|
| `rebac_teams` | `id`, `name` (unique per scope), `created_at` | `id` |
| `rebac_tuples` | `object_type`, `object_id`, `relation`, `subject_type`, `subject_id`, `subject_relation` (nullable), `created_at` | all tuple columns + `organization_id` |

Index `(organization_id, subject_type, subject_id)` for "what can this person reach". Store methods (sketch):

```ts
listTuples(scope, filter: { objectType?, objectId?, relation?, subjectType?, subjectId? }): Promise<Tuple[]>;
writeTuples(scope, add: Tuple[], remove: Tuple[]): Promise<void>; // one transaction
listTeams(scope), createTeam(scope, name), renameTeam(scope, id, name), deleteTeam(scope, id); // deleting a team also deletes its tuples
```

## 6. Evaluation rules

- `src/server/authz/evaluator.ts` is pure (no imports), like ABAC's.
- **Default deny.** There are no deny tuples in version 1.
- **Bounded:** traversal depth is capped (8) and every visited node is tracked, so a cycle (team in team) ends the search instead of looping.
- **Fail closed:** an unknown relation, an unknown object type or a malformed tuple grants nothing. A subject who is not an **active member** of the scope gets nothing, even if a tuple names them.
- **Tenant isolation:** every tuple query takes `actor.scope`. A tuple can never point across organizations, because teams and jobs are themselves tenant-owned.
- **Lock-out protection:** the `*` organization relation holds every permission and sees every record. Users cannot change their own organization role or their own team leadership.
- **Cost:** one tuple query per request for capabilities, and one per list or record check. No caching across requests, so a revoked relationship applies on the next request, the same guarantee roles give today.

## 7. Admin pages (pair folders for Next.js and TanStack)

- **Users** (`/admin/users`): organization role, as in RBAC, plus the person's teams (read-only).
- **Teams** (`/admin/teams`, new): create, rename and delete teams, and add or remove members and leads.
- **Sharing**: a "Shared with" card on the admin side (`/admin/teams/[id]` lists the jobs shared with the team). Sharing a single job from the job page waits for version 2, because job pages belong to the framework adapters.

Permission: reuse `roles:manage`, as ABAC's Policy Manager does (see decision 3).

## 8. Audit

Tuple and team changes are mutations, so they are audited inside the adapter's services:

- `diffChanges` with an allow-list (`team`, `relation`, `subject`), never raw rows.
- The proposed new entries in `src/wardstack/audit.ts` are `team:update` and resource type `team` (see decision 4).

## 9. Demo data and tests

Demo seed in both tenancy modes. **North Branch** gets team "Field crew": `staff2@demo.com` is lead and `staff@demo.com` is a member. The visible result: `staff2` (STAFF, no `jobs:view_all`) sees `staff`'s jobs as well as their own, and sees none of the jobs of people outside the team.

Tests:

- `model.test.ts`: the evaluator, including cycles, depth, inactive members and malformed tuples. Also an in-memory `RebacStore`.
- `isolation.test.ts`: cross-tenant tuples and team ids return 404.
- `services/jobs.test.ts`: runs against `assigneeVisibility` (unchanged expectations) **and** a ReBAC visibility stub.
- `smoke.mjs` and `browser.mjs` with `--auth rebac`: the team lead sees a team member's job; removing the lead takes access away on the next request.
- `boundaries.test.ts` and the security check apply unchanged. The role-name rule matters here: relations such as `manager` are data, never compared in code.

## 10. Cost and order of work

The matrix grows from 48 to 72 combinations, and CI from 48 to 72 jobs per push.

1. **Contract change:** `ResourceRef`, `VisibilityFilter`, `assigneeVisibility`, `jobs.list({ ids })` in both DB adapters and the memory store, and `createJobsService(store, authz)`. All 48 existing combinations must pass unchanged. This can ship before ReBAC exists.
2. `auth/rebac` as **beta**: the evaluator, model, store contract, Postgres and SQLite pairs, and tests.
3. Next.js pages, then TanStack pages.
4. Run `test:full` on all 24 ReBAC combinations, then promote to stable, following the release policy.

## Decisions needed

1. **Record-level scope for version 1.** Relationships decide *visibility* only, and actions stay organization permissions (recommended). The alternative is per-record actions now (alternative C: larger, and it changes the job pages).
2. **The contract change in §4:** add `canView` and `visibilityFilter` to `AuthModel`, and `ids` to `jobs.list`. This touches core, both DB adapters and the memory store, but no behaviour for RBAC or ABAC.
3. **Permission for the Teams page:** reuse `roles:manage` (recommended, as ABAC does), or add `teams:manage`. A new slug would also appear in the RBAC Role Matrix and the ABAC policies.
4. **Audit vocabulary:** add `team:update` and resource type `team` (recommended), or reuse `roles:update` as ABAC does.
5. **Ship step 1 on its own first** (recommended). It is a contract change with no user-visible effect, and the 48 existing combinations prove it before any ReBAC code exists.
