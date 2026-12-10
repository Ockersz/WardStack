# WardStack (`npx create-wardstack`) — Master Architectural Knowledge Base & Roadmap

## 1. Executive Summary & Vision
**WardStack** is an open-source, multi-template full-stack boilerplate and interactive CLI scaffolder (`npx create-wardstack`) built for rapid system delivery. It solves the repetitive setup of authentication, authorization, admin dashboards, and client branding so developers can immediately focus on client-specific domain logic.

### Core Value Propositions
1. **Zero-Friction Start:** One command (`npx create-wardstack`) scaffolds a production-ready application with authentication, access control, user/role management UI, and a local database (PostgreSQL in Docker, or a SQLite file that needs no Docker).
2. **Single-File Theme & Branding Engine (`wardstack.config.ts`):** Reskins the entire application (login screens, sidebars, buttons, data tables, and future forms) by editing one configuration file mapped to CSS Custom Properties.
3. **Security-First Access Control:** Enforces permissions strictly on the server/API boundary while mirroring those capabilities on the frontend for seamless UX.
4. **Progressive Complexity (v1 to v3):** Starts lean for rapid MVP validation (e.g., digitizing a local cleaning company or clinic in days) and scales to multi-stack architectures (Next.js all-in-one or Turborepo React + NestJS/Fastify) and advanced authorization models (**RBAC**, **ABAC**, and **ReBAC**).

---

## 2. Foundational Security & Authorization Principles

### A. Backend Enforcement vs. Frontend UX Mirroring
* **Backend = Security Boundary (Mandatory):** Every API endpoint, Server Action, and data mutation must enforce authorization before executing logic. Frontend checks are easily bypassed via browser DevTools, cURL, or Postman.
* **Frontend = UX Enhancement Layer:** Upon login (or via `GET /api/auth/me`), the server resolves the user's roles/policies into a flattened list of capabilities (e.g., `["jobs:view", "jobs:create"]`). The frontend consumes this list via an `AuthProvider` and `<Can do="...">` component to hide unauthorized menu items, disable read-only forms (`<fieldset disabled>`), or toggle action buttons.
* **Field-Level Protection:** When different roles share a single form (e.g., a Supervisor can edit `price`, while Staff can only view it), the frontend disables the restricted input AND the backend DTO/Zod validator strips or rejects unauthorized fields from incoming `POST`/`PATCH` payloads.

### B. Granular `resource:action` Permissions Over Hardcoded Roles
* **Rule:** Never hardcode role checks like `if (user.role === 'MANAGER')` in business logic.
* **Standard:** Evaluate granular slugs formatted as `resource:action` (e.g., `jobs:view`, `jobs:create`, `jobs:edit_pricing`, `jobs:approve`).
* **Benefit:** When business requirements evolve, permissions are reassigned via the database or policy engine without modifying or redeploying application code.

### C. Session & Token Architecture
* **One session cookie, checked against the database on every request.** The cookie holds a signed JWT (HS256, `jose`) that contains only the user id (`sub`), a token version (`ver`) and, in multi-tenant projects, the active organization id (`org`). On each request the server loads the user, their `isActive` flag, their membership in that organization and their capabilities there from the database. Deactivating a user, removing them from an organization or changing a role therefore takes effect on their very next request, with no refresh-token rotation or revocation list needed.
* **Server-side revocation with a token version.** Each user has a `token_version` column. Every JWT carries it as `ver`, and a token whose `ver` does not match the database is rejected (401); a token with no valid `ver` is rejected too. Logging out and changing a password bump the version atomically (`store.users.bumpTokenVersion`). A copied cookie therefore stops working as soon as the user logs out, on every device. When admins change their own password, the current browser receives a fresh cookie so they are not locked out.
* **The organization claim is a hint, not a grant.** `buildActor(userId, orgId)` re-verifies an *active* membership on every request. If it was revoked, the server falls back to another active membership, or treats the user as logged out. Switching organizations verifies membership on the server (403 otherwise) and issues a new cookie.
* **Cookie attributes:** `HttpOnly`, `SameSite=Strict`, `Path=/`, never a `Domain`.
  * In production the cookie is named `__Host-ws_session` and is `Secure`. Browsers only accept a `__Host-` cookie with these attributes, so a subdomain or plain-http page cannot set or overwrite it.
  * In development it is named `ws_session`, because `http://localhost` cookies are not `Secure`.
  * Code always gets the name from `sessionCookieName()` and clears the cookie with the same attributes, using `clearedSessionCookieOptions()`. A bare delete is ignored for `__Host-` cookies.
* **Lifetime:** the session lasts `SESSION_TTL_HOURS` (default 8). Login failures return the same error, with similar timing, for an unknown email, a wrong password and a deactivated user.
* **Login brute-force protection.** Failed logins are counted per client and normalized email (10 per 15 minutes). Beyond that, the login API returns 429 with a `Retry-After` header and the form shows "Too many attempts", even if the password is right. Success clears the counter, and unknown emails are counted the same way. The limiter is an interface (`RateLimiter` in `src/wardstack/rate-limit.ts`). The default is a bounded in-memory store for one process; multi-instance deployments should plug in Redis or similar. The client key comes from `X-Forwarded-For`, so deploy behind a proxy that sets it.
* **Startup environment validation with Zod.** A missing `DATABASE_URL`, or a `JWT_SECRET` under 32 characters, fails fast at server boot. Validation is lazy everywhere else, so `next build` needs no database.
* **Possible later hardening (not in v1):** short-lived access tokens with rotating refresh tokens, for stateless APIs or mobile clients that cannot afford a database lookup per request (e.g. the Turborepo stack in Phase 4).

### D. Append-Only Audit Log
* **Recorded where the rules are enforced.** The core services write the entries (sign-in, sign-out, organization switch, job create/update/complete/approve, user create/update) and so does the Role Matrix (one `roles:update` entry per role whose grants changed). A Server Action and the matching `/api/*` route therefore produce the same entry.
* **Immutable by contract.** The `DataStore.audit` contract has only `record` and `list`, so no adapter can offer an edit or a delete.
* **Redaction by allow-list.** Changes are stored as `{ field: { before, after } }` and built by `diffChanges()` from an explicit list of fields. Raw records are never stored, so a password or its hash cannot reach the log. A password change appears as `passwordChanged: true`.
* **No flooding.** Failed logins are not written, because anyone can trigger them without signing in; the login rate limiter handles them instead (§2C).
* **Per organization.** `audit_logs` is tenant-owned. Each organization sees only its own entries, through scoped, fail-closed queries. Reading needs the `audit:view` permission, which only ADMIN holds by default and which can be granted in the Role Matrix.

---

## 3. Repository & Distribution Architecture

WardStack is a **CLI scaffolder that assembles adapters**. It is not an npm runtime dependency: the generated project is plain code the client owns. Every project is built from one **core** plus one adapter on each of **five independent axes**:

| Axis | Released | Roadmap |
|---|---|---|
| `framework` | `nextjs` (App Router, full-stack), `tanstack` (TanStack Start: Vite, file routes, server functions) | `turborepo` (React + NestJS/Fastify), `hono` |
| `ui` | `tailwind` (shadcn-style components), `mui` (Material UI), `vanilla` (plain CSS, zero dependencies) | |
| `db` | `postgres` (Drizzle ORM, default), `sqlite` (Drizzle ORM + libSQL, no Docker; Turso-ready) | `mysql`, `mongodb` |
| `auth` | `rbac` (roles + permission matrix), `abac` (attribute policies, own rule evaluator), `rebac` (relationship tuples: teams and job sharing) | |
| `tenancy` | `single` (default), `multi` (organizations / branches) | |

Building one adapter per option keeps the work additive. 3 frameworks × 3 UI kits × 4 databases × 3 auth models × 2 tenancy modes is 216 combinations, but only about 15 adapters, because every adapter meets the others through fixed contracts.

```text
wardstack/
├── cli/                                 # Published to npm as `create-wardstack`
│   └── src/
│       ├── index.ts                     # Prompts (@clack/prompts) or flags -> selection
│       ├── registry.ts                  # Loads adapters, compatibility checks, roadmap ("coming soon") list
│       ├── compose.ts                   # Layers files, merges manifests, fills %%TOKENS%%
│       └── brand.ts                     # Input validation, derived brand colors
├── templates/
│   ├── core/                            # Always included. Knows no framework, UI kit or database
│   │   └── files/
│   │       ├── wardstack.config.ts      # Single-file brand & theme config
│   │       ├── permissions.config.ts    # Registry of resource:action slugs + default roles
│   │       └── src/wardstack/           # Contracts, permission checks, sessions, services (the security boundary)
│   ├── framework/<id>/                  # Routing, pages, server actions, API routes, @/server/guard
│   ├── ui/<id>/                         # Implements the UiKit contract in src/ui/
│   ├── db/<id>/                         # Implements the DataStore contract in src/server/db/
│   ├── auth/<id>/                       # Implements the AuthModel contract in src/server/authz/
│   ├── tenancy/<id>/                    # single | multi: TenantScope (src/tenancy/scope.ts) + TenancyRuntime
│   └── <kind>/<id>/with/<kind>-<id>/    # Pair folders: code for one specific combination
├── tests/                               # End-to-end smoke test (API + pages) and browser test (forms)
└── scripts/test-combos.mjs              # Release gate: generate -> install -> typecheck -> test -> build -> e2e
```

Each adapter has a `template.json` manifest and a `files/` folder. The manifest lists:

- `dependencies` and `devDependencies`
- `scripts`
- `env` variables
- `.gitignore` lines
- an optional `compatibleWith` allow-list
- `status`: `stable` or `beta`

### Contracts

Core code and every page depend only on interfaces and fixed module paths, never on a specific adapter:

| Module path | Provided by | Contract |
|---|---|---|
| `@/server/db` | db adapter | `DataStore` (users, members, jobs) |
| `@/server/authz` | auth adapter | `AuthModel` (capabilities, sync, roles) + its own storage contract (e.g. `RbacStore`) |
| `@/tenancy/scope`, `@/server/tenancy` | tenancy adapter | `TenantScope` (empty in single, `{ organizationId }` in multi) + `TenancyRuntime` (membership, organizations) |
| `@/ui` | ui adapter | `UiKit`: Button, Field, Fieldset, Table, AppShell, ThemeProvider, ... (proven with `satisfies UiKit`) |
| `@/server/guard` | framework adapter | `getActor`, `requireUser`, `requirePermission`, `currentActor` |

Every tenant-owned store method takes a `TenantScope`, and core services always pass `actor.scope`. So the services are written once and work in both tenancy modes; only the tenancy adapter decides what a scope contains.

Three rules follow from the contracts:

- **Pages use only `@/ui` components.** They contain no class names or inline styles, so swapping the UI kit needs no page changes.
- **Every UI adapter reads the `--ws-*` CSS variables** that come from `wardstack.config.ts`. Tailwind maps them into `@theme`, MUI builds its `createTheme` palette, radius and table density from the same config, and vanilla CSS uses them directly.
- **Every auth model exposes the same `<Can />` component and server guard.** Upgrading from RBAC to ABAC or ReBAC never touches domain code.

### Pair folders (`with/<kind>-<id>/`)

Some code only makes sense for one combination. It lives in a pair folder inside one of the two adapters:

- `auth/rbac/with/db-postgres/` and `auth/rbac/with/db-sqlite/`: the RBAC tables and the `RbacStore` for each database
- `auth/rbac/with/framework-nextjs/`: the Users and Role Matrix pages
- `ui/tailwind/with/framework-nextjs/`: the PostCSS config
- `ui/mui/with/framework-nextjs/`: the Emotion SSR cache provider for the App Router (`@mui/material-nextjs`)
- `ui/mui/with/framework-tanstack/`: the Emotion SSR cache provider for TanStack Start (a cache per request on the server, one in the browser)
- `*/with/framework-tanstack/`: the TanStack Start versions of the admin pages, the organization switcher, and each UI kit's Vite plugins (`vite.ui.mts`)
- `ui/vanilla` has no pair folder: plain CSS needs no framework glue
- `tenancy/multi/with/db-postgres/` and `tenancy/multi/with/db-sqlite/`: the `organizations` and `organization_members` tables, `organization_id` helpers, and the membership checks for each database
- `tenancy/multi/with/framework-nextjs/`: the organization switcher and `POST /api/auth/organization`

The CLI applies a pair folder only when both of its adapters are selected. A pair folder that doesn't exist yet means that combination isn't supported. The adapters' `compatibleWith` lists record this, so the CLI blocks the combination.

### How the CLI Scaffolder Works (`npx create-wardstack`)

The CLI asks for these, or takes them as flags:

1. **Project name and directory.**
2. **Client brand name and primary hex color.** These are injected into `wardstack.config.ts`. The button text color and sidebar color are derived from the brand color, with contrast checked.
3. **Framework, UI kit, database and authorization model.** Roadmap options are shown as "coming soon" and cannot be selected.
4. **Tenancy:** `single` (default) or `multi` (`--tenancy multi`, or `--multi-tenant`). Multi-tenant projects add organizations, explicit memberships and `organization_id` scoping on every tenant-owned table. Single-tenant projects contain none of it.

It then composes the layers in this order: core, the five adapters, then the matching pair folders.

- **Files:** if two layers write the same file, generation fails.
- **Manifests:** `package.json` is merged from the manifests. Conflicting versions or scripts fail generation.
- **Env files:** `.env.example` and `.env` are generated, with random secrets in `.env`.
- **`wardstack.json`:** records the selection for future upgrade tooling.

### Release Process

New options ship one at a time:

1. A new adapter starts as `beta`.
2. It becomes `stable` only after **every** combination it joins passes the release gate: generate, install, typecheck, unit tests, production build, database setup with an idempotent re-seed, an API and page smoke test for every role, and a browser test of the forms.
3. Static checks in the CLI test suite keep core free of framework, UI and database code, keep styling out of pages, and keep role-name checks out of business logic.
4. The browser test fails on any console error or hydration warning.
5. WardStack's own GitHub Actions workflow runs every combination in parallel on each pull request, so the whole matrix is checked in minutes instead of hours.

---

## 4. Single-File Theme Engine (`wardstack.config.ts`)

Every UI primitive (Tailwind CSS components, MUI components themed with `createTheme`, or plain CSS) reads from `:root` CSS Custom Properties injected by `<ThemeProvider>` at application boot. The brand comes from `wardstack.config.ts`; the neutral and status colors (page, surfaces, borders, text, badges) come from a shared light and dark palette in `src/wardstack/theme.ts`, so every UI kit supports **light, dark and system color modes** with CSS alone (no script, no flash). Visitors pick a mode in a Theme menu (sidebar and login page); the choice is a cookie the server reads, so the first paint is already right. See `docs/design/dark-mode.md`.

```typescript
export const wardstackConfig = {
  app: {
    name: "SparkleClean Ops",
    tagline: "Operations & Dispatch Portal",
    logoText: "SC",
    logoUrl: "/assets/logo.svg",
  },
  theme: {
    primary: "#0f766e",           // Brand primary color (buttons, active states, links)
    primaryForeground: "#ffffff",
    sidebarBg: "#042f2e",
    sidebarForeground: "#f0fdfa",
    accent: "#f59e0b",
    radius: "0.5rem",             // Global border-radius token
    denseTables: true,            // Toggle compact layout for data-heavy ERP/CRM tools
    colorMode: "system",          // "light" | "dark" | "system" (follow the visitor's OS)
    colorModeToggle: true,        // Theme menu for visitors (default / Light / Dark)
  },
} as const;
```

---

## 5. Phase 1 Implementation: Lean MVP Edition (Next.js + RBAC)

The initial release focuses on rapid MVP validation—helping developers digitize traditional businesses (e.g., cleaning services, repair shops, local clinics) in days.

### Tech Stack (v1)
* **Framework:** Next.js (App Router, TypeScript)
* **Database & ORM:** PostgreSQL + Drizzle ORM (`drizzle-kit`); or SQLite via libSQL + Drizzle (`--db sqlite`)
* **Auth:** HTTP-only JWT cookies (`jose` + `bcryptjs`)
* **UI:** Tailwind CSS + shadcn/ui
* **Local Dev:** `npm run setup` one-command bootstrap: Docker Compose for PostgreSQL, or a local `./data/*.db` file for SQLite (WAL mode, foreign keys enforced)

### Relational RBAC Schema
* `users`: `id`, `email`, `password_hash`, `name`, `is_active`, `created_at`
* `roles`: `id`, `name`, `description`
* `permissions`: `id`, `slug`, `description`
* `user_roles`: `user_id`, `role_id` *(+ optional `organization_id` for multi-tenancy)*
* `role_permissions`: `role_id`, `permission_id`

### Reference Scenario Included in v1: "Service Jobs / Dispatch"
To demonstrate multi-level form and field permissions out of the box, v1 ships with a working **Service Jobs** module alongside the **Users** and **Role-Permission Matrix** admin pages:
* **Owner (`ADMIN`):** Full access + Role Matrix configuration (`admin@demo.com`).
* **Supervisor (`MANAGER`):** Can view, create jobs, edit pricing (`jobs:edit_pricing`), and approve completed jobs (`jobs:approve`) (`supervisor@demo.com`).
* **Field Staff (`STAFF`):** Can view assigned jobs (`jobs:view`) and mark them complete (`jobs:complete`); pricing fields are read-only and creation/approval actions are hidden (`staff@demo.com`).
* **Dev-Mode Quick Login Switcher:** One-click login buttons on `/login` (`NODE_ENV === "development"`) allowing developers to demo role perspectives live to clients.

---

## 6. Future Roadmap (Beyond v1 RBAC & Next.js)

### Phase 2: Multi-Tenancy & Enterprise RBAC Enhancements
* **Organization / Branch Isolation (shipped as `--tenancy multi`):** an `organizations` table, explicit `organization_members`, and `organization_id` (NOT NULL, cascade) on jobs, `user_roles` and `role_permissions`, so one user can act as an Admin in Branch A and Staff in Branch B. Scoped queries fail closed, other organizations' records return 404, and the org claim in the session is re-verified on every request.
* **Audit Logging Module (shipped, both tenancy modes):** an append-only `audit_logs` table records `actor_id`, `actor_email`, `action`, `resource_type`, `resource_id`, allow-listed `before/after` JSON diffs, the client IP and a timestamp. It is written by the core services, not by middleware, so the UI and the JSON API are audited identically. Readable with `audit:view` at `/admin/audit` and `GET /api/audit`. See §2D.
* **Dynamic Form Builder / Schema Helpers:** Reusable utilities pairing Zod schemas with permission metadata so field-level read/write rules require minimal boilerplate.

### Phase 3: Advanced Authorization Overlays (`ABAC` & `ReBAC`)
All authorization templates will expose the exact same `<Can />` React interface and server guard signature so domain code never needs refactoring when upgrading access models:

1. **ABAC Overlay (`--auth abac`, shipped):**
   * Powered by a small, dependency-free policy evaluator (`evaluator.ts`): default deny, deny overrides allow, conditions ANDed, malformed policies fail closed.
   * Evaluates **User Attributes** (`roles`, `department`, `clearanceLevel`, custom `attributes.*`) and **Environment Context** (UTC hour and weekday). Policies and attributes are stored per tenant.
   * Includes a Policy Manager (`/admin/policies`: create, activate/deactivate, delete; locked admin policies) and attribute editing on the Users page. Policy changes are audited.
   * Not yet: **Resource Attributes** (`status === 'DRAFT'`, `ownerId === user.id`) and IP/location context; these need per-record checks in the services.
2. **ReBAC Overlay (`--auth rebac`, shipped; design in `docs/design/rebac.md`):**
   * Relationship tuples in the project's own database (`rebac_tuples`, `rebac_teams`), evaluated by a small dependency-free evaluator. No OpenFGA server to run.
   * Roles give permissions (from `permissions.config.ts`); relationships decide **which records**: a job is visible to its assignee, the lead of the assignee's team, and everyone on a team it is shared with. Services ask the model through `AuthModel.canView` / `visibilityFilter`, so RBAC and ABAC use the same path.
   * Includes the Role Matrix (role permissions stored as grant tuples, per organization) and a Teams manager (`/admin/teams`: leads, members, shared jobs). Both are audited.
   * Not yet (version 2): per-record actions (e.g. "editor of this job" without `jobs:edit`), nested teams, sharing from the job page.

### Phase 4: Multi-Stack Expansion (Beyond Next.js)
1. **Turborepo Enterprise Stack (`--stack=turborepo`):**
   * **Frontend:** React (Vite) + TanStack Router/Query + Tailwind + shadcn/ui.
   * **Backend:** Standalone **NestJS** or **Fastify** REST/GraphQL API with declarative decorators (`@RequirePermission('jobs:approve')`), Swagger/OpenAPI auto-docs, and Redis token revocation.
   * **Shared Package (`@wardstack/shared`):** Shared Zod schemas, TypeScript DTOs, and permission constants.
   * **Why:** Ideal for clients needing mobile apps (React Native / Flutter) consuming the same API, or heavy background job queues (BullMQ).
2. **Edge / Lightweight Stack (`--stack=hono`):**
   * **Hono** backend + React SPA deployable to Cloudflare Workers, Bun, or Node containers for ultra-low-cost hosting.
3. **Optional Core Utilities (`@wardstack/core`):**
   * Publish pure, zero-dependency TypeScript permission evaluators and theme token mappers to npm so existing projects can receive security updates without full template migrations.

---

## 7. AI Agent / Developer Implementation Prompt
When instructing an AI coding assistant (e.g., Antigravity) to generate or extend WardStack, enforce these non-negotiable constraints:
1. Always sync `permissions.config.ts` idempotently into the database via `npm run db:seed` and grant all permissions to `ADMIN` / `SUPER_ADMIN`.
2. Never rely on UI hiding for security; always pair `<Can do="...">` on the client with `requirePermission(...)` and Zod field stripping on the server.
3. Keep all visual styling bound to CSS variables defined by `wardstack.config.ts` so changing one file rebrands the entire application cleanly.