import { Outlet, createFileRoute, redirect, useLocation } from "@tanstack/react-router";
import { logoutFn } from "@/app/auth/auth.functions";
import { AppLink, useFormAction } from "@/app/navigation";
import { useOrganizationSwitch } from "@/app/org-switch";
import { loadShell } from "@/app/shell.functions";
import { AppShell, Button } from "@/ui";
import { AuthProvider } from "@/wardstack/react/auth-provider";
import { brand } from "@/wardstack/theme";

/**
 * The signed-in layout (pathless: /jobs, /admin/... are its children). Its
 * loader runs on the server on every navigation. Each child page's loader
 * still checks its own permission on the server, and every service call
 * checks again.
 */
export const Route = createFileRoute("/_app")({
  loader: async ({ location }) => {
    const shell = await loadShell();
    if (!shell) throw redirect({ to: "/login", search: { next: location.pathname === "/" ? undefined : location.pathname } });
    return shell;
  },
  component: AppLayout,
});

function AppLayout() {
  const shell = Route.useLoaderData();
  const pathname = useLocation({ select: (l) => l.pathname });
  const switchOrganization = useOrganizationSwitch();
  const [, logout, loggingOut] = useFormAction(() => logoutFn());

  const nav = shell.nav.map((item) => ({
    ...item,
    active: pathname === item.href || pathname.startsWith(`${item.href}/`),
  }));

  return (
    <AuthProvider user={shell.user} capabilities={shell.capabilities}>
      <AppShell
        brand={brand}
        nav={nav}
        LinkComponent={AppLink}
        organization={shell.organization && switchOrganization ? { ...shell.organization, action: switchOrganization } : undefined}
        user={{ name: shell.user.name, detail: shell.user.email, badges: shell.user.roles }}
        footer={
          <form action={logout}>
            <Button type="submit" variant="secondary" size="sm" disabled={loggingOut}>
              Log out
            </Button>
          </form>
        }
      >
        <Outlet />
      </AppShell>
    </AuthProvider>
  );
}
