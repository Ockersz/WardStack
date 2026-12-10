# create-wardstack

Scaffold a full-stack app that already has login, permission-based access control, admin pages for users and roles, and one-file branding.

![One app, three UI kits: the same Service Jobs page in Tailwind, MUI and plain CSS](https://raw.githubusercontent.com/Ockersz/WardStack/main/docs/images/ui-kits.png)

Requires Node 20.12 or later, and Docker only if you choose Postgres.

```bash
npx create-wardstack my-app
cd my-app
npm run setup   # starts the database (Postgres in Docker, or a SQLite file), creates tables, seeds demo data
npm run dev
```

Sign in at http://localhost:3000 as `admin@demo.com` / `demo1234`, or use the one-click role switcher on the login page (development only).

## Choose your stack

| | Available | Coming |
|---|---|---|
| Framework | Next.js, TanStack Start | Turborepo |
| UI | Tailwind CSS, MUI (Material UI), vanilla CSS | |
| Database | PostgreSQL (Drizzle), SQLite (Drizzle + libSQL, no Docker) | MySQL, MongoDB |
| Authorization | RBAC, ABAC, ReBAC (teams and job sharing) | |
| Tenancy | Single organization, multi-tenant | |

Non-interactive:

```bash
npx create-wardstack my-app --brand "SparkleClean Ops" --color "#0f766e" \
  --framework nextjs --ui tailwind --db postgres --auth rbac --tenancy single --yes
```

Add `--multi-tenant` (same as `--tenancy multi`) for organizations or branches with isolated data. One login can hold different roles in each organization and switch between them.

## Add your own resources

Inside a generated project:

```bash
npx create-wardstack add resource invoices \
  --fields "title:text, amount:money:guarded, dueDate:date?, paid:boolean" \
  --status draft,sent,paid --assignee
npm run db:generate && npm run db:migrate && npm run db:seed
```

This adds the table, a permission-checked and audited service with its tests, pages and a JSON API. The new permissions show up in the Role Matrix. The command only creates new files and never edits yours. Run `npx create-wardstack add --help` for every option.

## What you get

- Login with HttpOnly, SameSite=Strict session cookies.
- `resource:action` permissions enforced on the server for every page, server action and API route.
- A `<Can do="...">` component for the UI, which mirrors the server rules.
- Field-level rules: for example, only users with `jobs:edit_pricing` can change a price. The field is disabled in the form and rejected by the server.
- Admin pages: Users and a Role-Permission Matrix. Permission changes need no redeploy.
- `wardstack.config.ts`: change the brand name and colors in one place.
- An append-only audit log, written by the services, readable at `/admin/audit`.
- Light and dark mode (or follow the OS), with a Theme menu and no flash on load.
- `npm run check:security`, run before the tests, which flags role-name checks, unchecked service methods and other rule breaks in later changes. Plus a CI workflow, Dependabot and CODEOWNERS.
- A working "Service Jobs" module to copy from, with Owner, Supervisor and Field staff roles.

The generated project is plain code with no runtime dependency on WardStack.

Source, docs and screenshots: https://github.com/Ockersz/WardStack. MIT licensed.
