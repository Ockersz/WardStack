import { createServerFn } from "@tanstack/react-start";
import { getActor } from "@/server/guard";
import { can } from "@/wardstack/permissions";
import { navItems } from "./nav";
import { organizationSwitcher } from "./org-switcher";

/**
 * Data for the signed-in layout, loaded on the server on every navigation:
 * the user, their capabilities (for <Can>/useCan, UX only), the sidebar items
 * they may see and, in multi-tenant projects, their organizations.
 * Returns null when nobody is signed in.
 */
export const loadShell = createServerFn({ method: "GET" }).handler(async () => {
  const actor = await getActor();
  if (!actor) return null;
  return {
    user: { id: actor.userId, email: actor.email, name: actor.name, roles: actor.roles },
    capabilities: [...actor.capabilities],
    nav: navItems.filter((item) => can(actor, item.permission)).map(({ href, label }) => ({ href, label })),
    organization: await organizationSwitcher(actor),
  };
});
