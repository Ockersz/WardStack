import { headers } from "next/headers";
import Link from "next/link";
import type { ReactNode } from "react";
import { requireUser } from "@/server/guard";
import { AppShell, Button } from "@/ui";
import { can } from "@/wardstack/permissions";
import { AuthProvider } from "@/wardstack/react/auth-provider";
import { brand } from "@/wardstack/theme";
import { logoutAction } from "../login/actions";
import { navItems } from "./nav";
import { organizationSwitcher } from "./org-switcher";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const actor = await requireUser();
  const pathname = (await headers()).get("x-pathname") ?? "";

  const nav = navItems
    .filter((item) => can(actor, item.permission))
    .map((item) => ({
      href: item.href,
      label: item.label,
      active: pathname === item.href || pathname.startsWith(`${item.href}/`),
    }));

  return (
    <AuthProvider
      user={{ id: actor.userId, email: actor.email, name: actor.name, roles: actor.roles }}
      capabilities={[...actor.capabilities]}
    >
      <AppShell
        brand={brand}
        nav={nav}
        LinkComponent={Link}
        organization={await organizationSwitcher(actor)}
        user={{ name: actor.name, detail: actor.email, badges: actor.roles }}
        footer={
          <form action={logoutAction}>
            <Button type="submit" variant="secondary" size="sm">
              Log out
            </Button>
          </form>
        }
      >
        {children}
      </AppShell>
    </AuthProvider>
  );
}
