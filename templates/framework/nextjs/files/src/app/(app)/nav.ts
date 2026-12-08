import { authzNavItems } from "@/server/authz";
import type { NavItemDefinition } from "@/wardstack/contracts";

/** Sidebar items. Each is shown only to users holding its permission. */
export const navItems: NavItemDefinition[] = [
  { href: "/jobs", label: "Jobs", permission: "jobs:view" },
  ...authzNavItems,
  { href: "/admin/audit", label: "Audit log", permission: "audit:view" },
];
