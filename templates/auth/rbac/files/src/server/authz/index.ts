/** Contract entry point for the auth adapter. Everything else imports from "@/server/authz". */
import { store } from "@/server/db";
import type { NavItemDefinition } from "@/wardstack/contracts";
import { createRbacModel, createRoleMatrixService } from "./model";
import { rbacStore } from "./store";

export const authz = createRbacModel(rbacStore);
export const roleMatrix = createRoleMatrixService(rbacStore, authz, store.audit);

/** Admin pages this auth model adds to the sidebar. */
export const authzNavItems: NavItemDefinition[] = [
  { href: "/admin/users", label: "Users", permission: "users:view" },
  { href: "/admin/roles", label: "Roles & permissions", permission: "roles:manage" },
];
