# AGENTS.md — WardStack

Instructions for AI coding agents working in this repository. Read this before writing or changing code.

The product vision is in [wardstack_architectural_knowledge_base.md](wardstack_architectural_knowledge_base.md). This file describes how the repository is **actually built** and supersedes the knowledge base wherever they differ. In particular, the knowledge base's `base/` + `stack-*` + `auth-overlays/` layout has been replaced by the adapter design below.

## What WardStack is

`npx create-wardstack` generates a full-stack app with these parts already set up:

- authentication
- permission-based access control
- admin pages for Users and a Role-Permission Matrix
- one-file branding (`wardstack.config.ts`)
- a local database with one command (Postgres in Docker, or a SQLite file with no Docker)
- optional multi-tenancy (organizations or branches with isolated data)

Developers pick a framework, a UI kit, a database, an auth model and a tenancy mode. The CLI assembles a project from **adapters**. The generated project is plain code with no runtime dependency on WardStack.

## Release status

| Kind | Released (stable) | Planned |
|---|---|---|
| framework | `nextjs` (default), `tanstack` (TanStack Start) | `turborepo` |
| ui | `tailwind` (default), `mui`, `vanilla` (plain CSS, no dependencies) | |
| db | `postgres` (default), `sqlite` (Drizzle; libSQL, no Docker) | `mysql`, `mongodb` |
| auth | `rbac` (default), `abac` (attribute policies), `rebac` (relationships and teams) | |
| tenancy | `single` (default), `multi` | |

**Release policy:** one new option at a time. An option is marked `"status": "stable"` only after every combination it joins passes `npm run test:full`. Planned options appear in the CLI as "coming soon" and cannot be selected (see `PLANNED` in [cli/src/registry.ts](cli/src/registry.ts)).

## Repository layout

```text
cli/                      create-wardstack (published to npm)
  src/index.ts            prompts + flags -> selection
  src/registry.ts         loads adapters, compatibility checks, PLANNED list
  src/compose.ts          layers files, merges manifests, fills %%TOKENS%%
  src/add.ts              `create-wardstack add resource` (plan, refuse to overwrite, write)
  src/resource/           field spec parsing, template rendering, generated barrels
  src/brand.ts            input validation, derived colors
templates/
  core/                   always included; knows no framework, UI kit or DB
  framework/<id>/         e.g. nextjs: routing, pages, server actions, API routes, guard
  ui/<id>/                tailwind | mui | vanilla: implements the UiKit contract in src/ui/ (no framework imports)
  db/<id>/                postgres | sqlite: implements DataStore in src/server/db/
  auth/<id>/              e.g. rbac: implements AuthModel in src/server/authz/
  tenancy/<id>/           single | multi: TenantScope (src/tenancy/scope.ts) and TenancyRuntime
  <kind>/<id>/with/<otherKind>-<otherId>/   pair folders (see below)
  resource/               templates for `add resource`: core/ (registry, definition, service + tests, form fields),
                          db/<id>/ (schema, store), framework/<id>/ (pages, actions, API). Not an adapter layer.
cli/test/                 fast CLI tests; boundaries.test.ts enforces the rules below statically
tests/
  smoke.mjs               API + page checks for every role against a running app
  browser.mjs             drives the real forms in Edge/Chrome (playwright-core)
scripts/test-combos.mjs   release gate: generate -> install -> typecheck -> test -> build -> e2e
```

Each adapter folder has a `template.json` manifest and a `files/` folder.

## How composition works

1. **Layers are applied in this order:**
   - `core`
   - `framework`, `ui`, `db`, `auth`, `tenancy`
   - each adapter's pair folders, for the other adapters that were picked
2. **Files** under each layer's `files/` are copied to the same path in the project. If two layers write the same path, generation **fails**. Never let two layers own one file.
3. **Manifests are merged.** `dependencies`, `devDependencies` and `scripts` go into `package.json`. If two layers give the same key different values, generation fails. `env` entries are merged into `.env.example` and `.env`. Entries with `"generate": "secret"` get random values. `gitignore` entries are merged into `.gitignore`.
4. **Tokens** like `%%BRAND_NAME%%` are replaced in text files and in env examples. An unknown token fails generation. Current tokens: `PROJECT_NAME`, `DB_NAME`, `BRAND_NAME`, `LOGO_TEXT`, `PRIMARY`, `PRIMARY_FOREGROUND`, `SIDEBAR_BG`, `SIDEBAR_FOREGROUND`, `STACK_SUMMARY`.
5. **Compatibility:** `compatibleWith` in a manifest restricts the allowed partners, e.g. RBAC lists `"db": ["postgres", "sqlite"]`; both tenancy adapters list the databases they have pair folders for. A pair that needs glue code must have that glue in a pair folder.
6. **CI and code owners:** core ships `.github/workflows/ci.yml` (`npm ci`, `check:security`, `typecheck`, `test`, `build` on every pull request and push to `main`; `permissions: contents: read`, no database, no secrets) `.github/dependabot.yml` (weekly npm and GitHub Actions updates with a release cooldown; the TypeScript major stays pinned) and `.github/CODEOWNERS` (placeholder owner `@your-org/security-reviewers` on the security-critical files). Every generated project must pass that workflow with no `.env`, so `typecheck`, `test` and `build` must never need a database or a real secret. `compose.test.ts` checks the workflow and that every `CODEOWNERS` path exists in every combination: when you move or rename a listed file, update `CODEOWNERS` too.
7. **Record:** the CLI writes `wardstack.json` (the selection and layers) for future upgrade tooling. `.gitignore` is generated because npm strips `.gitignore` files from published packages. Never add one under `files/`.

**Pair folders** (`with/<kind>-<id>/`) hold code that only makes sense for one combination. Examples:

- `auth/rbac/with/db-postgres/`, `auth/rbac/with/db-sqlite/`: the RBAC tables and the `RbacStore` implementation for each database
- `auth/rbac/with/framework-nextjs/`: the Users and Role Matrix pages
- `auth/abac/with/db-postgres/`, `auth/abac/with/db-sqlite/`: the `abac_policies` and `abac_subjects` tables and the `AbacStore` implementation
- `auth/abac/with/framework-nextjs/`: the Users pages (with department and clearance level) and the `/admin/policies` Policy Manager
- `auth/rebac/with/db-postgres/`, `auth/rebac/with/db-sqlite/`: the `rebac_teams` and `rebac_tuples` tables and the `RebacStore` implementation; `auth/rebac/with/framework-*/`: the Users, Role Matrix and `/admin/teams` pages
- `ui/tailwind/with/framework-nextjs/`: the PostCSS config
- `ui/mui/with/framework-nextjs/`: `src/ui/cache-provider.tsx` (`AppRouterCacheProvider`, Emotion SSR). The MUI adapter itself imports no framework: its `ThemeProvider` imports `./cache-provider`, which every framework pair provides
- `ui/vanilla` needs no pair folder and no dependency: `src/ui/styles.css` is plain CSS (`.ws-*` classes reading `var(--ws-*)`; `--wsv-*` holds only fonts and sidebar overlays), imported by the root layout like any other kit
- `tenancy/multi/with/db-postgres/`, `tenancy/multi/with/db-sqlite/`: the `organizations` and `organization_members` tables, tenant helpers and the `TenancyRuntime` for each database (`tenancy/single/with/db-*` hold the no-op tenant helpers and `members`)
- `tenancy/multi/with/framework-nextjs/`: the organization switcher, its server action and `POST /api/auth/organization`
- `*/with/framework-tanstack/`: the same glue for TanStack Start: the RBAC, ABAC and ReBAC admin pages (Users, Role Matrix, Policy Manager, Teams), `org-switcher.ts` + `org-switch.ts`, `vite.ui.mts` from each UI kit for its Vite plugins, and `ui/mui/with/framework-tanstack/src/ui/cache-provider.tsx` (Emotion SSR)

A pair folder may have its own `template.json` with dependencies.

## The contracts (do not break them)

Core and every page depend only on these interfaces and module paths. Swapping an adapter must not require changes anywhere else.

| Module path | Provided by | Contract |
|---|---|---|
| `@/server/db` | db adapter | `store: DataStore` (including the append-only `audit` section), `getDbEnv()`, `closeDb()` (see `src/wardstack/contracts.ts`) |
| `@/server/authz` | auth adapter | `authz: AuthModel` (including the record-visibility rule `canView` + `visibilityFilter`, and the optional `seedDemo`), `authzNavItems` |
| `@/ui` | ui adapter | every component in `UiKit` (`src/wardstack/ui-contract.ts`), proven by `export const uiKit = {...} satisfies UiKit` |
| `@/ui/styles.css` | ui adapter | global styles, imported once by the root layout |
| root layout (`app/layout.tsx`, `routes/__root.tsx`) | framework adapter | reads the `ws_theme` cookie with `parseColorMode`, renders `<html {...colorModeAttributes(choice)}>` and `<ThemeProvider colorMode={choice}>` (`@/wardstack/color-mode`) |
| `@/server/guard` | framework adapter | `getActor`, `requireUser`, `requirePermission`, `currentActor`, `startSession(actor)`, `endSession` |
| `@/tenancy/scope` | tenancy adapter | `TenantScope` type, `scopeFor`, `assertScope`, `organizationIdOf`, `scopeKey`, `TENANCY` (pure TypeScript) |
| `@/server/tenancy` | tenancy adapter (multi: in its db pair) | `tenancy: TenancyRuntime` (membership checks, organization lookups) |
| `@/server/tenancy/demo` | tenancy adapter | `demoPlan: DemoTenant[]` |
| `@/server/db/tenant`, `@/server/db/members` | tenancy × db pair | tenant column/filter helpers for schema files and stores; `DataStore["members"]` |
| `src/app/(app)/org-switcher.ts` | tenancy × framework pair | `organizationSwitcher(actor)` returns `OrganizationSwitcherProps` or `undefined`, for `AppShell` |

Two more fixed points:

- The auth model defines the **storage contract** it needs (RBAC: `RbacStore`, ABAC: `AbacStore`, both in `src/server/authz/store-contract.ts`). Each DB adapter implements it in a pair folder.
- `src/wardstack/testing/memory-store.ts` is the smallest reference implementation of `DataStore`, `AuthModel` and `TenancyRuntime`, in both tenancy modes. A new DB adapter must behave the same way.
- **Permissions say what, visibility says which records.** A service checks the permission (`assertCan`) first, then asks the auth model whether the actor can see the record (`authz.canView`, a 404 if not) or which records a list may return (`authz.visibilityFilter`). Each record type's rule is in the registry `recordTypes` (`src/wardstack/record-types.ts`: `{ type, assignee, viewAll? }`, jobs plus the resources from `src/resources/visibility.ts`); `ResourceRef.type` is a registered type, and an unknown type sees nothing (fail closed). RBAC and ABAC use `assigneeVisibility` (`src/wardstack/visibility.ts`): for an assignee type, its `viewAll` permission (`jobs:view_all`) sees every record and everyone else sees the records assigned to them; for a type without an assignee, everyone who passed the view permission sees every record in the scope. ReBAC applies the same rule and adds its relationship paths. Auth models never name a record type or a `view_all` slug themselves. Visibility never grants an action. `store.jobs.list(scope, visibility)` requires the filter: `{ all: true }`, or the jobs matching ANY criterion (`assigneeIds`, `ids`); a filter with no criteria returns nothing.
- **Resource barrels** (`src/resources/{permissions,audit,visibility,nav}.ts`) are generated files, empty in a new project. `create-wardstack add resource` rewrites them from the `resources` list in `wardstack.json`; never edit them by hand. The first `add` also creates `src/server/db/resources/index.ts` (the stores) and `src/server/resources.ts` (the services). `permissions.config.ts`, `AUDIT_ACTIONS`/`AUDIT_RESOURCE_TYPES` (with their labels), `recordTypes` and each framework's `nav.ts` spread them. Design: [docs/design/resource-generator.md](docs/design/resource-generator.md).
- **Generated resources** (`create-wardstack add resource <name> --fields ... [--status a,b] [--assignee]`) only write new files and the barrels, and never edit a file a person may have changed. They build on core's `src/wardstack/resource-kit.ts` (field schemas, `formToInput`, display helpers) and `resource-store.ts` (`ResourceStore<R, New, Patch>`, every method takes a `TenantScope`; `testing/memory-resource-store.ts` is its reference implementation). Templates use `%%TOKEN%%`, `__RES__` in paths and line markers `%%IF FLAG%%` / `%%IF !FLAG%%` / `%%END%%` (flags `ASSIGNEE`, `STATUS`, `GUARDED`); an unknown token or flag fails. A template change must keep `cli/test/add.test.ts` and `test:fast -- --with-resource` green. Every stable framework and database has its resource templates (`add.test.ts` checks it): a new framework or database adapter must add `templates/resource/framework/<id>/` or `templates/resource/db/<id>/`.
- **Every tenant-owned store method takes a `TenantScope`** (`members`, `jobs`, role grants, user roles). In single-tenant projects the scope is an empty object; in multi-tenant projects it is `{ organizationId }`. Core services pass `actor.scope` and are identical in both modes.

Changing a contract means updating **every** adapter that implements it, in the same change.

## Non-negotiable rules for generated code

1. **Security is enforced in services, on the server.**
   - Every method in `templates/core/files/src/wardstack/services/` calls `assertCan(actor, slug)` before touching data.
   - Pages, server actions and API routes call services. They never query the store directly.
   - Server actions and API routes get the user with `currentActor()`.
2. **Check permissions, never roles.**
   - No `role === "..."` checks, anywhere.
   - Slugs are `resource:action` and typed as `PermissionSlug` from `permissions.config.ts`, so a typo fails typecheck.
   - To add one: add it to `permissions.config.ts`, then run `db:seed`.
3. **Client checks are UX only.**
   - In **server components** use `can(actor, slug)`. Hidden UI must not be sent to the browser: `<Can>` children are still serialized into the React payload.
   - In **client components** use `<Can do>` or `useCan()`.
   - Every client check has a matching server check.
4. **Field-level rules.**
   - Restricted fields go in a `fieldPermissions` map (see `jobFieldPermissions`) and are checked by `assertFieldPermissions`.
   - Unauthorized fields are **rejected**, not silently stripped.
   - The client disables those inputs; disabled inputs are not submitted.
   - Unknown fields are rejected by strict Zod schemas.
5. **The same auth interface for every model.** RBAC, ABAC and ReBAC all implement `AuthModel`. `<Can>`, `requirePermission` and the services never change when the model is swapped.
6. **No styling in pages.**
   - Pages and framework code use only `@/ui` components.
   - No class names, inline styles or UI-library imports outside `src/ui/`.
   - Colors, radius and brand name come from `wardstack.config.ts`, via `--ws-*` CSS variables (`src/wardstack/theme.ts`).
   - Neutral and status colors (page, surfaces, borders, text, danger, the badge/alert tones) come from `neutralPalette` in `src/wardstack/theme.ts`, emitted as `--ws-*` variables too (`--ws-surface`, `--ws-text-muted`, `--ws-success-bg`, ...). UI kits never hardcode a color: no hex, `rgb()` or Tailwind palette class (`bg-white`, `text-slate-500`) in `templates/ui/` (Tailwind uses the mapped classes `bg-surface`, `text-fg-muted`, `border-line`, `bg-tone-success`, ...; MUI builds its palette from `neutralPalette`). This is what lets every kit follow a color mode ([docs/design/dark-mode.md](docs/design/dark-mode.md)).
   - **Color modes.** `neutralPalette` has a `light` and a `dark` scheme. `theme.colorMode` in `wardstack.config.ts` is `"system"` (default: follow the OS), `"light"` or `"dark"`. `themeToCssText()` places each scheme with `colorSchemeRules`: the default on `:root`, the other on `:root[data-theme="..."]`, and in system mode the dark scheme also in `@media (prefers-color-scheme: dark) { :root:not([data-theme]) }`. It is CSS only: no script, and no flash. Brand-colored text and focus rings use `--ws-primary-text` (the brand color adjusted to 4.5:1 per scheme by `withContrast` in `src/wardstack/color.ts`); buttons keep `--ws-primary`. The sidebar keeps its brand colors in both modes.
   - **A visitor's choice.** Every kit implements `ColorModeToggle` (a native `<select>` labeled "Theme": the configured default, Light, Dark) and renders it itself in `AppShell` (under the nav) and `AuthLayout` (under the card) when `theme.colorModeToggle` is true; pages never place it. It calls `applyColorMode` (`src/wardstack/color-mode.ts`), which sets `<html data-theme>` at once and writes the `ws_theme` cookie (`Path=/; SameSite=Lax`, a year; `Secure` on https; deleted for the default). It is a UX preference, not a permission: no server check, no audit entry, not `HttpOnly`. The root layout reads the cookie on every request, allow-listed by `parseColorMode` (anything but `light`/`dark` is ignored), so the server-rendered HTML is already in the chosen mode. Next.js: reading `cookies()` in the root layout makes every route dynamic (they already were, through the session). TanStack: the root route loads it with the `loadColorMode` server function (`staleTime: Infinity`; `router.invalidate()` refreshes it).
   - **MUI** builds `colorSchemes.light`/`dark` from `neutralPalette` with `cssVariables`, and `createWardstackTheme` rewrites `generateStyleSheets` and `applyStyles` onto the same selectors. Its provider uses `defaultMode="light"` and `storageManager={null}`, so MUI's JavaScript mode never changes (no hydration mismatch, nothing in `localStorage`). MUI kit code reads `theme.vars.palette`, never `theme.palette`.
7. **Sessions.**
   - The JWT (HS256, `jose`) holds only the user id (`sub`), the user's token version (`ver`) and, in multi-tenant projects, the active organization id (`org`). It lives in an `HttpOnly`, `SameSite=Strict`, `Path=/` cookie with **no `Domain`**.
  - **Production** names the cookie `__Host-ws_session` and makes it `Secure`. Development and test use `ws_session`, not `Secure`.
  - Always get the name from `sessionCookieName()`. Never hardcode it.
  - Always clear the cookie with `clearedSessionCookieOptions()`. A bare `cookies().delete()` sends no `Secure` flag, so browsers ignore it for `__Host-` cookies and the user stays logged in.
   - The user, `isActive`, organization membership and capabilities are loaded from the database on every request, so deactivation, removal from an organization and role changes apply immediately.
   - **Server-side revocation.** `users.token_version` (`UserRecord.tokenVersion`) must equal the JWT's `ver`, or `buildActor` returns `null` (401). A token without a valid integer `ver` is rejected. `store.users.bumpTokenVersion(id)` increments it atomically. It is bumped by `authService.logout` (called by `endSession()`, so by `logoutAction` and `POST /api/auth/logout`) and by a password change in `usersService.update`. This signs the user out of **every** device. When admins change their own password, `updateUserAction` re-issues a cookie for the current browser.
   - **Login rate limiting.** `authService.login(email, password, clientKey)` counts failures per (client, normalized email) through a `RateLimiter` (`src/wardstack/rate-limit.ts`): 10 failures in 15 minutes, then `TooManyRequestsError` (429 with a `Retry-After` header from `http.ts`, a form error from `form-state.ts`), even for a correct password. A successful login clears the counter. The default `createMemoryRateLimiter` is bounded in memory and per process: behind several instances, implement `RateLimiter` on Redis or similar. The client key is the first `X-Forwarded-For` entry (`src/server/client-key.ts`), which only a trusted proxy may set.
   - Env vars are validated with Zod. They are checked at boot from `instrumentation.ts`, and lazily everywhere else, so `next build` needs no database.
8. **Lock-out protection.**
   - Roles with `permissions: "*"` (ADMIN) always hold every permission and cannot be edited in the matrix.
   - Roles pre-selected for new users come from `newUserDefaultRoles` in `permissions.config.ts`, never from UI code.
   - Users cannot change their own roles or deactivate themselves.
9. **The dev quick-login switcher** renders, and its action works, only when `NODE_ENV === "development"`.
10. **The proxy is optimistic only.** `src/proxy.ts` (Next 16's replacement for middleware) redirects users with no valid token. It is not a security check.
11. **Tenant isolation (multi-tenant).**
    - Scoped queries **fail closed**: `tenantWhere`/`tenantValues`/`scopeKey` throw `TenantScopeError` on a missing or empty scope. There is no unscoped fallback.
    - Tenant-owned tables get `organization_id uuid NOT NULL` (FK, `ON DELETE CASCADE`) by spreading `tenantColumns()`; join tables add it to the primary key with `tenantKey(t)`. Never write `organization_id` by hand.
    - Users are global (one login per person). Membership lives in `organization_members` and can be deactivated per organization. A person can hold different roles in different organizations; role grants (the Role Matrix) are per organization too.
    - The session JWT carries an `org` claim. `buildActor(userId, orgId)` re-verifies **active** membership in the database on every request; if it was revoked it falls back to another active membership, or to logged out.
    - Switching (`switchOrganizationAction`, `POST /api/auth/organization`) verifies membership on the server (403 if not a member) and issues a **new** cookie.
    - Records of another organization return **404**, never 403.
    - Lock-out protection applies within the active organization. An admin may change the name or password only of people who belong to no other organization.
    - Single-tenant output contains no organizations tables, no `organization_id` columns and no switcher.

12. **Audit logging (append-only).**
    - `store.audit` has only `record(scope, entry)` and `list(scope, filter)`. Never add `update` or `delete`, in the contract or in an adapter.
    - Entries are recorded **inside the services** (`auth`, `jobs`, `users`) and the Role Matrix (`roles:update`), so server actions and `/api/*` routes are audited the same way. Pages and routes never write audit entries.
    - Actions and resource types come from the allow-lists in `src/wardstack/audit.ts` (`AUDIT_ACTIONS`, `AUDIT_RESOURCE_TYPES`). Add new ones there.
    - `changes` is built only with `diffChanges(before, after, allowedKeys)` and an explicit allow-list (e.g. `JOB_AUDIT_FIELDS`). Never put a raw record, a password or a hash in it; a password change is logged as `passwordChanged: true`.
    - Failed (unauthenticated) logins are **not** written to the table: they are rate limited instead, so they cannot flood it.
    - `audit_logs` is tenant-owned (`tenantColumns()`). Entries are recorded in the scope where the action happened (an organization switch: in the organization entered). Reading needs `audit:view` (ADMIN only by default; assignable in the Role Matrix): `auditService.list`, `GET /api/audit?action=&resourceType=&limit=` (unknown values: 400; limit default 100, max 200) and `/admin/audit`.
    - Audit writes are not in the same transaction as the change they describe. If the audit insert fails, the request fails, but the change has already been saved.

## Seeding

`npm run db:seed` does three things, and is idempotent:

- **Syncs `permissions.config.ts`** in every organization. It upserts slugs and deletes stale ones. `*` roles get every slug. Other default roles get their defaults **only when they are first created** (or when a new organization is created, via `authz.initializeScope`); after that, the Role Matrix owns them.
- **Creates `ADMIN_EMAIL` as ADMIN** if that is set (multi-tenant: in the `ADMIN_ORGANIZATION` organization, default "Head office").
- **Seeds demo data** from `demoPlan` (`src/server/tenancy/demo.ts`) when `SEED_DEMO=true`. This never runs in production.

Demo logins (password `demo1234`):

| Email | Role |
|---|---|
| `admin@demo.com` | ADMIN |
| `supervisor@demo.com` | MANAGER |
| `staff@demo.com` | STAFF |
| `staff2@demo.com` | STAFF |

Multi-tenant projects seed two organizations. **North Branch** has the roles above and four jobs. **South Branch** has `admin@demo.com` as STAFF and `supervisor@demo.com` as MANAGER, and two jobs. Switching the admin between them visibly changes permissions and jobs.

## Commands (repo root)

| Command | Purpose |
|---|---|
| `npm install` | Install CLI and test dependencies |
| `npm run create -- <dir> [--brand ..] [--color ..] [--framework ..] [--ui ..] [--db ..] [--auth ..] [--tenancy single\|multi] [--multi-tenant] [-y] [--no-install] [--no-git]` | Run the CLI from source |
| `npm run typecheck:cli` | Typecheck the CLI and its tests |
| `npm run test:cli` | Fast CLI suite (`node:test` via tsx, ~2 s): brand helpers, registry, compose, and the architecture boundary checks |
| `npm run test:fast` | Fast dev loop (~20 s/combo with warm cache): generate, link cached `node_modules`, typecheck, unit tests (no `next build`, no Docker) |
| `npm run test:combos` | Every stable combination: generate, cached install, typecheck, unit tests, build |
| `npm run test:e2e` | The above, plus the database (Docker for Postgres, a fresh file for SQLite), setup, idempotent re-seed, `next start`, `tests/smoke.mjs` |
| `npm run test:full` | The above, plus `next dev` and `tests/browser.mjs` (needs Edge or Chrome) |
| `npm run build:cli` | Compile the CLI to `cli/dist` (`npm pack` in `cli/` also copies `templates/`) |

Harness options: `--only <framework-ui-db-auth-tenancy>` (e.g. `nextjs-tailwind-postgres-rbac-multi`), `--beta` (include beta adapters), `--out <dir>` (default `.tmp/combos`), `--no-build` (skip `next build`, ignored when `--e2e` is set) `--fresh` (bypass `.tmp/deps-cache/` and run a cold `npm install`) and `--with-resource` (after install, `add` the two resources in `RESOURCES`, `invoices` with every field type, a guarded field, a status and an assignee, and `notes` with none; smoke and the browser test then check their API and pages through `--resources`; frameworks without resource templates are tested without them). The harness caches `node_modules` by `package.json` dependency hash in `.tmp/deps-cache/` and links it into each combo — do not delete `.tmp/deps-cache/` between iterations, and never run two harnesses on the same `--out` folder at once. Use `test:cli` + `test:fast` while iterating, and save `test:e2e` / `test:full` for final verification. `--e2e` needs Docker only for Postgres combos; SQLite combos need none.

**WardStack's own CI** (`.github/workflows/combos.yml`): on every pull request and push to `main` it runs `typecheck:cli` + `test:cli`, then one parallel job per combination (`--list-combos --beta`, so new adapters are picked up automatically) running `test:full --with-resource` on Ubuntu (Docker and Chrome included), so the generated resources are tested on every combination too. It is the place to run the whole matrix; locally, run the combinations your change touches.

**Generated project commands:**

- `npm run setup`: DB up, migrations generated and applied, seed
- `npm run dev`, `npm run build`, `npm start`
- `npm run typecheck`, `npm test` (runs Vitest through `scripts/vitest.mjs`, which normalizes a lower-case Windows drive letter in the working directory; otherwise Vitest loads its runner twice and every suite fails with "reading 'config'")
- `npm run db:seed`, `db:generate`, `db:migrate`

## ABAC adapter notes (`auth/abac`)

- `src/server/authz/evaluator.ts` is a pure policy decision point (no imports). **Default deny; deny overrides allow;** the conditions of one policy are ANDed, and a policy with no conditions matches everyone.
- Conditions are `{ field, op, value }`. Fields: `roles`, `department`, `clearanceLevel` (1-5), `attributes.<key>`, `env.hour` and `env.weekday` (UTC). Ops: `eq`, `neq`, `gte`, `lte`, `in`, `includes`. A missing attribute never matches.
- **Malformed input fails closed:** a malformed allow grants nothing; a malformed deny still denies (all actions if its actions are malformed too). Unknown slugs are dropped.
- Subject attributes (`abac_subjects`: roles, department, clearance level, attributes) and policies (`abac_policies`, name unique per scope) are tenant-owned, so a person can have different attributes in each organization.
- **Lock-out protection:** roles with `permissions: "*"` get every permission, and no deny applies to them. Their policies are `locked`: editing, deactivating or deleting them returns 403. Users cannot change their own attributes (403).
- **Seeding:** a scope with no policies gets the defaults: one `Role: <ROLE>` policy per `defaultRoles` entry (the same baseline as RBAC) plus `Finance can price jobs` (department `finance` and clearance >= 3 may `jobs:edit_pricing`). After that, the Policy Manager owns them: `db:seed` only restores locked policies and prunes stale slugs, and never brings back deleted defaults.
- `/admin/policies` needs `roles:manage`. Policy changes are audited as `roles:update` (resource type `role`, resource id = policy id, `changes.policy` = name); attribute changes as `user:update`.
- Departments offered in the Users form come from `ABAC_DEPARTMENTS` in `model.ts`.

## ReBAC adapter notes (`auth/rebac`)

Design: [docs/design/rebac.md](docs/design/rebac.md).

- **Roles say what, relationships say which records.** Roles are tuples on the organization (`organization:self#MANAGER@user:<id>`). What each role may do is stored per organization as grant tuples (`permission:<slug>#granted@role:<ROLE>#member`) and edited in the **Role Matrix** (`/admin/roles`, the same pages as RBAC through the same `roleMatrix` service). Relationships decide which jobs a person sees, through `canView`/`visibilityFilter`. Visibility never grants an action.
- **Role Matrix seeding, as in RBAC:** `initializeScope` and `db:seed` apply a role's defaults from `permissions.config.ts` once per organization and mark it (`role:<ROLE>#initialized@organization:self`); after that the matrix owns it, and `db:seed` only prunes grants of slugs or roles that left the config. Super roles (`"*"`) store no grants, always hold everything and cannot be edited. Matrix changes are audited as `roles:update`.
- Visibility works the same for every record type with an assignee (`recordAccess(userId, objectType, ...)` in the evaluator; shares of one type never count for another). For jobs: a job is visible to: holders of `jobs:view_all`; its assignee (the `assignee_id` column, not a tuple); the **lead** of any team its assignee belongs to; and everyone on a team it is **shared** with (`job:<id>#shared_with@team:<id>#member`; a lead counts as a member). The evaluator also accepts direct shares with one user (`@user:<id>`); the admin pages only share with teams.
- `src/server/authz/evaluator.ts` is pure (no imports). **Default deny**, no deny tuples, and teams contain people, never teams, so a check is at most three tuple queries with no recursion. Malformed tuples grant nothing.
- Tables (tenant-owned): `rebac_teams` (name unique per scope) and `rebac_tuples` (every tuple column plus `organization_id` in the key; `subject_relation` is `""` for a direct subject). An empty id list in a `TupleFilter` matches nothing.
- **Teams service** (`teamService`, `/admin/teams`): every method needs `roles:manage`. Only active members can be added. **Nobody can change their own place in a team or delete a team they belong to** (403); the People form sends the actor's own row through hidden inputs so saving leaves it as it is. Only jobs the actor can see can be shared (404). Changes are audited as `team:update` (resource type `team`, `changes.team` = name; leads, members and shared jobs as ids).
- **Seeding:** `seedDemo` (the optional `AuthModel` hook, called by `db:seed` with `SEED_DEMO=true`) creates the team **Field crew** wherever both field-staff demo users are members: `staff2@demo.com` leads it and `staff@demo.com` is a member, so `staff2` sees `staff`'s jobs.

## TanStack Start adapter notes (`framework/tanstack`)

- `vite.config.mts` maps `@` with an explicit `resolve.alias`, not tsconfig paths: Vite's dependency scanner only follows `resolve.alias`. Without it the scan fails, nothing is pre-bundled, and `vite dev` reloads the page mid-session whenever a page first imports a new package (flaky browser tests, lost form input).
- Vite 8 + TanStack Start. Config is `vite.config.mts` (the generated package has no `"type": "module"`); it spreads `uiVitePlugins()` from `vite.ui.mts` (imported with its extension, so Vite's future native config loader accepts it), which each UI kit provides in `ui/<id>/with/framework-tanstack/`.
- Pages are file routes in `src/routes/` (`_app.tsx` is the authenticated layout; `api/**` are server routes with the same JSON API as Next). Data comes from `createServerFn` loaders/actions in `src/app/**/*.functions.ts`, which call the services. There are no server components: every route component ships to the browser, so a loader must only return what the actor may see (decide with `can()` on the server, as Next pages do).
- `src/routeTree.gen.ts` is generated: `pretypecheck` runs `scripts/routes.mjs`; `vite dev`/`vite build` regenerate it.
- `npm start` runs `scripts/serve.mjs` (srvx): loads `.env`, forces `NODE_ENV=production`, serves `dist/client` and `dist/server/server-entry.mjs`, and adds the security headers to static files too. `src/server-entry.ts` validates env at boot.
- `src/start.ts` registers the security-header middleware and Start's CSRF middleware for server functions (adding `start.ts` disables the default one, so it must stay).
- The router navigates by URL first, so `AppLink`/`useGo` preload the route, then navigate. `useFormAction` awaits `router.invalidate({ sync: true })` so the page shows fresh data before the success message.
- **MUI:** `src/ui/cache-provider.tsx` gives the server a NEW Emotion cache per request (a shared one would skip styles already sent to an earlier visitor) and the browser ONE cache created at module load, before hydration, which moves the streamed `<style data-emotion="mui ...">` tags into `<head>`. Result: styled HTML on first paint and no hydration mismatch.
- **Stateful checkboxes:** MUI's `Checkbox` ignores a changed `defaultChecked`, so after a save (`invalidate`) forms key their checkbox groups on the saved server data (`<Table key={JSON.stringify(grants)}>`, the Access fieldset by roles + active). The same applies to the Next.js pages, which `revalidatePath` re-renders.
- **ABAC:** `policies.functions.ts` returns only display fields (conditions rendered to text on the server). Row buttons (`policy-row-actions.tsx`) use `useFormAction`: a 403 (locked policy) goes to `/forbidden`, like Next.

## SQLite adapter notes (`db/sqlite`)

- Driver: `@libsql/client` + `drizzle-orm/libsql` (prebuilt binaries, no C++ build tools on Windows; async transactions like Postgres; local `file:` URLs and remote Turso `libsql://` URLs with `DATABASE_AUTH_TOKEN`). Next.js 16 already lists `@libsql/client` and `libsql` in its built-in `serverExternalPackages`, so `next.config.ts` is unchanged.
- `setup` = `db:generate && db:migrate && db:seed`. No Docker. The default `DATABASE_URL` is `file:./data/<db_name>.db`; `drizzle.config.ts` and `client.ts` create `./data/` on first use. `data/`, `*.db`, `*.db-wal` and `*.db-shm` are gitignored.
- `client.ts` sets `PRAGMA journal_mode = WAL` and `PRAGMA foreign_keys = ON` for local files, then **verifies** foreign keys are on before any query runs (libSQL enables them on every pooled connection; if they are ever off, every query fails rather than skipping `ON DELETE CASCADE`). Write transactions are `BEGIN IMMEDIATE` with a 5 s busy timeout.
- Schema parity with Postgres: ids are `text` with `crypto.randomUUID()`, booleans are `integer({ mode: "boolean" })`, timestamps are `integer({ mode: "timestamp_ms" })` (millisecond ordering; ties broken by `rowid`), and `audit_logs.changes` is `text({ mode: "json" })`. Malformed ids are rejected by `isUuid` before any query, exactly like Postgres.

## Adding a new option (e.g. a new UI kit `ui/<id>`)

1. Create `templates/ui/<id>/template.json` with `"status": "beta"` and its dependencies.
2. Implement **every** `UiKit` component in `files/src/ui/`, ending with `satisfies UiKit`, plus `files/src/ui/styles.css`. Read every color from the `--ws-*` variables (brand from `wardstack.config.ts`, neutrals and tones from `neutralPalette`); never hardcode one (MUI: `createTheme` in `src/ui/mui-theme.ts`). The core test `theme.test.ts` fails if the kit uses a `--ws-*` name the theme does not define. Every kit must look right in both color modes: `tests/browser.mjs` checks pages in a browser set to dark.
   - Keep **native form semantics**: a real `<fieldset disabled>`, a real `<select>` (MUI: `NativeSelect`), and `name`/`value`/`aria-*` on the real `<input>`, so `FormData`, disabled-fieldset submission and Playwright behave exactly like the other kits.
   - `LinkButton`, `TextLink` and `AppShell` receive `LinkComponent` (e.g. `next/link`) from **server** components. A component function cannot be passed into a `"use client"` component, so these must stay server-compatible: render `<LinkComponent>` there and put client-only styling inside it (see `ui/mui/files/src/ui/links.tsx`). `AppShell` must also work in the browser: Next.js renders it from the client component `src/app/(app)/app-shell.tsx`, which marks the active nav item with `usePathname()` (a layout stays mounted across navigation, so a path read on the server goes stale). The layout still filters the nav items by permission on the server.
3. Add pair folders for framework-specific glue (e.g. `with/framework-nextjs/`).
4. Add `compatibleWith` to any adapter that cannot work with it yet.
5. Remove it from `PLANNED` in `cli/src/registry.ts`.
6. Iterate with `npm run test:fast -- --beta --only nextjs-<id>-sqlite-rbac-single`, then run `npm run test:full -- --beta --only nextjs-<id>-sqlite-rbac-single` (and `-multi`) until it passes, then set `"status": "stable"`. Without `--beta`, `--list-combos` and the harness include only stable adapters.

The same pattern applies to the other kinds:

- **A DB adapter** implements `DataStore`, plus `RbacStore` in `auth/rbac/with/db-<id>/` and `AbacStore` in `auth/abac/with/db-<id>/`, plus a resource table and `ResourceStore` in `templates/resource/db/<id>/`.
- **An auth model** implements `AuthModel` and its own storage contract, plus its admin pages in a framework pair folder.
- **A framework adapter** implements `@/server/guard`, pages, actions and API routes using only `@/ui` and the services, plus `org-switcher.ts` in each `tenancy/<id>/with/framework-<id>/`, plus the resource pages, actions and API in `templates/resource/framework/<id>/`.
- **Every DB adapter** also needs `tenancy/<id>/with/db-<id>/` for each tenancy mode: `tenant.ts`, `members.ts` and, for `multi`, the organization schema and `src/server/tenancy/index.ts`.

## Tests

Each kind of test lives in its own place:

- **Unit tests in generated projects** (Vitest, `npm test`). They need no database: they use `src/wardstack/testing/memory-store.ts`.
  - Core service tests go next to the service (`services/*.test.ts`).
  - Auth-model tests go in the auth adapter (`auth/<id>/files/src/server/authz/model.test.ts`). Each includes an in-memory store (`RbacStore`, `AbacStore`).
  - Use `createTestWorld()` from `memory-store.ts`: the same tests run in both tenancy modes.
  - Audit tests (`audit:view`, recording, filters, redaction) are in `services/audit.test.ts`. The Role Matrix's `roles:update` entries are tested in the RBAC `model.test.ts`.
  - Multi-tenant security tests (cross-tenant 404s, switching, revoked membership, fail-closed scopes, per-organization audit logs) are in `tenancy/multi/files/src/tenancy/isolation.test.ts`.
  - `vitest.config.mts` (core) maps `@/` to `src/` and loads `src/wardstack/testing/fast-hashing.ts`, which makes bcrypt use cost 4 in unit tests only (bcryptjs is pure JavaScript: cost 12 made suites slow and time out under load). `password.ts` itself stays at cost 12. Config files are `.mts`: generated packages are CommonJS, and Vite's coming native config loader rejects ESM in `.ts` there.
- **CLI tests** (`cli/test/`, `npm run test:cli`): pure functions and `compose()` against temp-folder fixtures, plus composing the real templates.
- **Security check in generated projects** (`templates/core/files/scripts/check-security.mjs`): `npm run check:security` and `pretest`. It applies the same rules to the generated project after developers (and their agents) change it, scanning `src/` by role (`src/ui/`, `src/app/` + `src/routes/`, `src/wardstack/services/`), not by framework. Accepted exceptions are `// wardstack-allow <rule>: <reason>` comments and are listed on every run. `cli/test/security-check.test.ts` plants a violation for every rule in a Next.js and a TanStack project; `compose.test.ts` requires every combination to pass it. A new adapter must pass it without new `wardstack-allow` comments, unless the reason is reviewed. When you add a rule, add a planted violation for it.
- **Boundary tests** (`cli/test/boundaries.test.ts`) fail the build when:
  - pure core files (`src/wardstack/*.ts` except `ui-contract.ts`, `services/*.ts`, and every `tenancy/*/files/src/tenancy/scope.ts`) import `react`, `next`, `drizzle-*`, a database driver (`postgres`, `@libsql/*`, ...), a UI library, or `@/ui`, `@/server` or `@/app`;
  - framework code, `auth/*/with/framework-*` or `tenancy/*/with/framework-*` contains `className=`, `style=`, a hex color, or a UI-library import;
  - a UI adapter's own `files/` imports a framework (`next`, `@mui/material-nextjs`, ...); that glue belongs in `ui/<id>/with/framework-*`;
  - a UI kit (`templates/ui/**`) contains a hex color, an `rgb()`/`hsl()` color or (Tailwind) a palette class such as `bg-white` or `text-slate-500`;
  - any non-test template file compares against a role name (`=== "ADMIN"`, `case "STAFF":`, `.includes("MANAGER")`, `.role ===`).
  - Don't weaken these checks to make a change pass. Fix the code instead.
- **End to end** (`tests/smoke.mjs`, `tests/browser.mjs`): run by the combo harness, which passes `--tenancy` and `--auth` (RBAC checks the Role Matrix, ABAC the Policy Manager). Ports are probed for free ones, so a local service on a default port does not break a run. `browser.mjs` fails on any console error, uncaught exception or hydration warning in the page (failed resource loads excepted: it opens 403/404 pages on purpose).

## Template code conventions

- Generated projects use TypeScript strict mode and the `@/*` → `src/*` path alias.
- Drizzle schema files use **relative imports** (drizzle-kit ignores tsconfig paths). Every adapter adds tables as its own file in `src/server/db/schema/`.
- Template files must stay valid TypeScript after token replacement. Put tokens inside string literals.
- Next.js 16: request APIs are async (`await cookies()`, `await params`). Middleware is `src/proxy.ts`. `next dev` writes its own block into the project's `AGENTS.md`. The generated `AGENTS.md` (from `templates/core/files/AGENTS.md`) is meant to receive it.
- Generated projects pin TypeScript 5.9. TypeScript 7 (the native port) is untested with `next build`.

## Before you finish a change

- [ ] `npm run typecheck:cli` and `npm run test:cli` pass (this includes the generated-project security check on every combination).
- [ ] `npm run test:full` passes for every combination your change touches, in both tenancy modes. Use `test:e2e` if no browser is available, and say so.
- [ ] Every new endpoint, action or service method checks a permission on the server.
- [ ] Every new tenant-owned table uses `tenantColumns()`, and every query on it goes through `tenantWhere`/`tenantValues` with `actor.scope`.
- [ ] New slugs are in `permissions.config.ts`. No role-name checks.
- [ ] Every new mutating service method records an audit entry, with an allow-listed `diffChanges` and no secrets.
- [ ] No styling outside `src/ui/`. No hardcoded brand values.
- [ ] No file is written by two layers. Shared code is in `core`, and combination-only code is in a pair folder.
- [ ] Contracts changed? Every implementing adapter is updated in the same change.
