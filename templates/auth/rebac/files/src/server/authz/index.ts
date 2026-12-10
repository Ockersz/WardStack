/** Contract entry point for the auth adapter. Everything else imports from "@/server/authz". */
import { store } from "@/server/db";
import type { NavItemDefinition } from "@/wardstack/contracts";
import { createRebacModel, createRoleMatrixService, createTeamService } from "./model";
import { rebacStore } from "./store";

export const authz = createRebacModel(rebacStore);
/** Role Matrix (/admin/roles): what each role may do, per organization. */
export const roleMatrix = createRoleMatrixService(rebacStore, authz, store.audit);
/** Teams and job sharing (/admin/teams). */
export const teamService = createTeamService(rebacStore, store, store.audit, authz);

/** Admin pages this auth model adds to the sidebar. */
export const authzNavItems: NavItemDefinition[] = [
  { href: "/admin/users", label: "Users", permission: "users:view" },
  { href: "/admin/roles", label: "Roles & permissions", permission: "roles:manage" },
  { href: "/admin/teams", label: "Teams", permission: "roles:manage" },
];
