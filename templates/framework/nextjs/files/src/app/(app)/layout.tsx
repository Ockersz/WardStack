import type { ReactNode } from "react";
import { requireUser } from "@/server/guard";
import { Button } from "@/ui";
import { can } from "@/wardstack/permissions";
import { AuthProvider } from "@/wardstack/react/auth-provider";
import { brand } from "@/wardstack/theme";
import { logoutAction } from "../login/actions";
import { AppShellWithNav } from "./app-shell";
import { navItems } from "./nav";
import { organizationSwitcher } from "./org-switcher";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const actor = await requireUser();
  // Which items this user may see is decided here, on the server; AppShellWithNav
  // only marks the current one, so hidden items never reach the browser.
  const nav = navItems
    .filter((item) => can(actor, item.permission))
    .map((item) => ({ href: item.href, label: item.label }));

  return (
    <AuthProvider
      user={{ id: actor.userId, email: actor.email, name: actor.name, roles: actor.roles }}
      capabilities={[...actor.capabilities]}
    >
      <AppShellWithNav
        brand={brand}
        nav={nav}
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
      </AppShellWithNav>
    </AuthProvider>
  );
}
