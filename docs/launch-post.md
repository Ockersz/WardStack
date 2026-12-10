# WardStack: a full-stack starter where permissions come first

Most internal tools and client portals I've seen start the same way. Someone adds login, then an `isAdmin` flag, and then `if (user.role === "ADMIN")` spreads through the pages. Six months later a client asks for a role that can edit jobs but not their prices, and nobody can say for sure which checks still guard what.

WardStack is a project generator that starts from the other end:

```bash
npx create-wardstack my-app
```

It generates a full-stack app with these already set up and tested together:

- sign-in;
- permission-based access control;
- admin pages for users and a role-permission matrix;
- an audit log;
- a database you start with one command.

You then build your actual product on top.

![The same Service Jobs page in Tailwind, MUI and plain CSS](images/ui-kits.png)

## From zero to a branded app

![Terminal demo](images/demo.gif)

```bash
npx create-wardstack sparkleclean --brand "SparkleClean Ops" --color "#0f766e" --db sqlite -y
cd sparkleclean
npm run setup   # migrate + seed, about 5 seconds on SQLite
npm run dev
```

Sign in as `admin@demo.com` / `demo1234` and you have a working operations portal in your client's colors. It has a jobs list, users, roles, an audit log and dark mode. Every option is also a flag (`--framework`, `--ui`, `--db`, `--auth`, `--tenancy`, `--brand`, `--color`, `-y`), so the same command runs in a script or a CI job without prompts.

## Pick your stack

| | Options |
|---|---|
| Framework | Next.js 16 (App Router), TanStack Start |
| UI kit | Tailwind (shadcn-style), MUI, plain CSS with no dependencies |
| Database | Postgres (Docker), SQLite (libSQL file, no Docker) |
| Auth model | RBAC (roles), ABAC (attribute policies), ReBAC (relationships and teams) |
| Tenancy | single organization, or multi-tenant with isolated data |

That's 72 combinations. Every one is generated, installed, type-checked, unit-tested and built on every change. Then the real app is started against a real database and driven in a browser, for every role.

The output is plain code. There is no `@wardstack/runtime` package to upgrade, and nothing calls home. Delete the generator and the app keeps working.

## Rules that the code enforces

A few things are deliberately hard to get wrong.

**Check permissions, never roles.** Code asks `can(actor, "jobs:edit_pricing")`. The slugs live in one `permissions.config.ts` and are typed, so a typo fails typecheck. Which role holds which permission is data, edited in the Role Matrix, so the new "edits jobs but not prices" role is two checkboxes, not a deploy.

![Owner and staff see different jobs; the Role Matrix decides](images/roles.png)

**Security lives in services, on the server.**
- Every service method calls `assertCan` before it touches data.
- Pages, server actions and API routes go through the services, never the database.
- Hiding a button is only for looks: the server refuses the request either way.
- Restricted fields are rejected, not silently dropped.

**Sessions you can actually revoke.**
- The session JWT carries a token version, checked against the database on every request. Logging out or changing a password signs the user out on every device.
- Deactivating a user or changing their roles applies on the next request.
- Failed logins are rate-limited.

**An append-only audit log.** The services record who did what. Changes are diffed against an allow-list of fields, so a password or a hash never ends up in the log.

**Multi-tenancy that fails closed.** In multi-tenant projects every tenant-owned query takes a scope. A missing scope throws; it does not fall back to "all rows". Another organization's records return 404, not 403, so their existence doesn't leak.

**A check that keeps holding after day one.** The generated project includes `npm run check:security`, which runs before the tests. It flags role-name comparisons, service methods without a permission check, pages that query the store directly, raw SQL and raw HTML, and styling outside the UI kit. That matters most when the next change is made by a coding agent: the project ships an `AGENTS.md` with the same rules, and the check catches what an agent gets wrong anyway.

## Branding in one file

`wardstack.config.ts` holds the brand name, logo text, primary color, radius and color mode. Everything else derives from it:
- sidebar colors;
- a text variant of the brand color that keeps 4.5:1 contrast in light and dark mode;
- the CSS variables every UI kit reads.

Dark mode is CSS only. The server reads the visitor's Theme choice from a cookie, so the first paint is already right, with no flash.

![Dark mode in every kit](images/ui-kits-dark.png)

## How it's built

Each option is an adapter: a folder of files plus a manifest. The generator layers them:
1. the core;
2. the framework, UI kit, database, auth model and tenancy adapters;
3. small pair folders holding the glue for one specific pair, for example "RBAC tables on SQLite".

Two layers writing the same file is a generation error, not an override. Pages depend only on contracts (`DataStore`, `AuthModel`, `UiKit`), so swapping Tailwind for MUI changes `src/ui/` and nothing else. Adding a fourth UI kit or a third database means implementing those contracts, and the test matrix grows on its own.

## Try it, and tell me what breaks

- Repository: https://github.com/Ockersz/WardStack
- Architecture and rules: [AGENTS.md](../AGENTS.md)
- Coming next: Turborepo, MySQL and MongoDB adapters, released one at a time, each only after every combination it joins passes the full suite.

If you build client portals, field-service tools or anything with "roles" in the brief, I'd love to hear where it fits and where it doesn't.
