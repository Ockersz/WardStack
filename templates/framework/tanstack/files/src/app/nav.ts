import { authzNavItems } from "@/server/authz";
import type { NavItemDefinition } from "@/wardstack/contracts";
import { resourceNavItems } from "@/resources/nav";

/** Sidebar items. Each is shown only to users holding its permission (filtered on the server). */
export const navItems: NavItemDefinition[] = [
  { href: "/jobs", label: "Jobs", permission: "jobs:view" },
  ...resourceNavItems,
  ...authzNavItems,
  { href: "/admin/audit", label: "Audit log", permission: "audit:view" },
];
