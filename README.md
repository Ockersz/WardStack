# WardStack

**Generate a full-stack app with users, roles, permissions and admin pages already set up. Brand it from one file.**

```bash
npx create-wardstack my-app
```

![One app, three UI kits: the same Service Jobs page in Tailwind, MUI and plain CSS](docs/images/ui-kits.png)

WardStack builds a project from the options you pick: framework, UI kit, database, auth model and tenancy. The result is plain code that you own. It has no runtime dependency on WardStack, so you can change anything.

[![npm](https://img.shields.io/npm/v/create-wardstack)](https://www.npmjs.com/package/create-wardstack) Requires Node 20.12 or later, and Docker only if you choose Postgres.

## What you get

- **Sign-in and sessions.** HttpOnly JWT cookies, revoked on the server (logout or a password change signs out every device), and rate-limited login.
- **Permission-based access control.** Code checks `jobs:edit`, never `role === "ADMIN"`. Slugs are typed, so a typo fails typecheck. Every check runs in a server-side service, and the UI only hides what the server already refuses.
- **Admin pages.** Users and a Role-Permission Matrix, plus a Policy Manager (ABAC) or Teams (ReBAC), with lock-out protection.
- **An audit log.** Append-only, written by the services, with field allow-lists and no secrets in it.
- **One-file branding.** Name, logo text, colors and radius come from `wardstack.config.ts`.
- **Dark mode.** Light, dark or follow the OS, with a Theme menu. It is CSS only, so there is no flash on load.
- **A database in one command.** `npm run setup` starts Postgres in Docker, or creates a SQLite file with no Docker. It then migrates and seeds demo users.
- **Optional multi-tenancy.** Organizations with isolated data, per-organization roles and an organization switcher.
- **Guard rails for later changes.** `npm run check:security` runs before the tests. It catches role-name checks, unchecked service methods, store access from pages and styling outside the UI kit, whether a person or an agent wrote the change. The project also ships a CI workflow, Dependabot and CODEOWNERS.

![Dark mode in every kit](docs/images/ui-kits-dark.png)

## Same data, different permissions

The owner sees every job, can create jobs and has the admin pages. Field staff see only the jobs assigned to them, and no admin pages. Which role may do what is set in the Role Matrix, not in code.

![Owner and staff views of the jobs list, and the Role Matrix](docs/images/roles.png)

## From zero to running

![Terminal: create-wardstack scaffolds a branded app, then npm run setup migrates and seeds it](docs/images/demo.gif)

```bash
npx create-wardstack sparkleclean --brand "SparkleClean Ops" --color "#0f766e" --db sqlite -y
cd sparkleclean
npm run setup     # database up, migrate, seed
npm run dev       # http://localhost:3000
```

Sign in as `admin@demo.com`, `supervisor@demo.com` or `staff@demo.com`. The password is `demo1234` for each.

The demo above uses the real output of a run. npm's funding and audit notices and drizzle-kit's config lines are trimmed. On that machine `npm install` took about 2 minutes and `npm run setup` about 5 seconds.

## Add your own resources

The demo's Service Jobs module shows the pattern. To add your own, run this inside the project:

```bash
npx create-wardstack add resource invoices \
  --fields "title:text, amount:money:guarded, dueDate:date?, paid:boolean, details:longtext?" \
  --status draft,sent,paid \
  --assignee
npm run db:generate && npm run db:migrate && npm run db:seed
```

It writes, for your framework and database:

- the table and its store;
- a service that checks `invoices:view`, `:create`, `:edit` and `:delete` (plus `:edit_amount` for the guarded field, and `:view_all` with `--assignee`), applies record visibility and writes audit entries;
- unit tests for that service;
- the list, new and detail pages, and a JSON API at `/api/invoices`.

The new permissions appear in the Role Matrix (or the Policy Manager). Admins hold them at once; you decide who else does.

Field types are `text`, `longtext`, `number`, `money`, `date` and `boolean`. Add `?` to make a field optional and `:guarded` to give it its own permission. `--dry-run` lists the files without writing them.

The command only creates new files. It refuses to overwrite one, and it never edits a file you may have changed: it regenerates only a few files marked "generated", from the list in `wardstack.json`. Commit first, then review its output as one diff.

## Options

Run it with no flags to answer prompts. Or pass every choice as a flag for scripts and CI: `-y` fills in defaults for anything you leave out and never prompts.

| Option | Flag | Choices |
|---|---|---|
| Framework | `--framework` | `nextjs` (default), `tanstack` (TanStack Start) |
| UI kit | `--ui` | `tailwind` (default), `mui`, `vanilla` (plain CSS, no dependencies) |
| Database | `--db` | `postgres` (default, Docker), `sqlite` (libSQL file, no Docker) |
| Auth model | `--auth` | `rbac` (default, roles), `abac` (attribute policies), `rebac` (relationships and teams) |
| Tenancy | `--tenancy` | `single` (default), `multi` (or `--multi-tenant`) |
| Brand | `--brand`, `--color` | Any name; a hex color such as `#0f766e` |

Other flags: `--no-install`, `--no-git`, `--list-combos`, `--version`, `--help`.

All 72 combinations are tested end to end on every change: generate, add two resources, install, typecheck, unit tests, build, then the real app checked with an API smoke test and in a browser. Options still in progress (Turborepo, MySQL, MongoDB) show as "coming soon" in the prompts.

## Run from source

To try unreleased changes, run the CLI from this repository:

```bash
git clone https://github.com/Ockersz/WardStack.git
cd WardStack
npm install
npm run create -- ../my-app --db sqlite -y
```

## How it works

Each option is an **adapter**: a folder of files plus a manifest. The CLI copies the core, then each adapter, then small *pair folders* holding the glue for one specific pair (for example, the RBAC tables for SQLite). It refuses to generate a project if two layers write the same file. Pages and services depend only on contracts (`DataStore`, `AuthModel`, `UiKit`, ...), which is why swapping an adapter needs no changes anywhere else.

- [AGENTS.md](AGENTS.md): the architecture, contracts and rules (for contributors and coding agents)
- [docs/design/dark-mode.md](docs/design/dark-mode.md), [docs/design/rebac.md](docs/design/rebac.md): design notes
- [docs/releasing.md](docs/releasing.md): how releases are published (npm trusted publishing with provenance)

## Contributing

```bash
npm run typecheck:cli && npm run test:cli               # fast checks (~30 s)
npm run test:fast -- --only nextjs-tailwind-sqlite-rbac-single
npm run test:full -- --only nextjs-tailwind-sqlite-rbac-single   # build + real app + browser
```

CI runs `test:full` for every combination on each pull request.

## License

MIT. See [LICENSE](LICENSE).
