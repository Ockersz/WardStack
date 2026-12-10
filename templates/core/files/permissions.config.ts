/**
 * Declarative registry of every permission in the app, as `resource:action` slugs.
 *
 * - Add a slug here, then run `npm run db:seed` to sync it into the database.
 * - Code checks slugs, never role names. Slugs are typed, so a typo fails `npm run typecheck`.
 * - `defaultRoles` are created on first seed. Roles with `"*"` always get every permission
 *   and cannot be edited in the Role Matrix (this prevents admin lock-out).
 *   Other roles get their defaults only when first created; after that the Role Matrix owns them.
 * - Resources added with `npx create-wardstack add resource` bring their own slugs
 *   (src/resources/permissions.ts). Grant them to roles in the Role Matrix.
 */
import { resourcePermissions } from "./src/resources/permissions";

export const permissions = {
  "jobs:view": "View jobs assigned to you",
  "jobs:view_all": "View every job, not only the ones assigned to you",
  "jobs:create": "Create jobs",
  "jobs:edit": "Edit job details (customer, address, schedule, assignee, notes)",
  "jobs:edit_pricing": "Set or change a job's price",
  "jobs:complete": "Mark a job as completed",
  "jobs:approve": "Approve completed jobs",
  "users:view": "View the user list",
  "users:manage": "Create users, change their roles and deactivate them",
  "roles:manage": "Edit the role-permission matrix",
  "audit:view": "View the audit log",
  ...resourcePermissions,
} as const;

export type PermissionSlug = keyof typeof permissions;

export interface RoleDefinition {
  description: string;
  permissions: "*" | readonly PermissionSlug[];
}

export const defaultRoles = {
  ADMIN: {
    description: "Owner. Full access, including users and the role matrix.",
    permissions: "*",
  },
  MANAGER: {
    description: "Supervisor. Creates and prices jobs, approves completed work.",
    permissions: [
      "jobs:view",
      "jobs:view_all",
      "jobs:create",
      "jobs:edit",
      "jobs:edit_pricing",
      "jobs:approve",
      "users:view",
    ],
  },
  STAFF: {
    description: "Field staff. Sees assigned jobs and marks them complete.",
    permissions: ["jobs:view", "jobs:complete"],
  },
} as const satisfies Record<string, RoleDefinition>;

export type DefaultRoleName = keyof typeof defaultRoles;

/** Roles pre-selected when an admin creates a user. Change here, not in UI code. */
export const newUserDefaultRoles: readonly DefaultRoleName[] = ["STAFF"];
