import { tenancy } from "@/server/tenancy";
import type { Actor } from "@/wardstack/permissions";
import type { OrganizationSwitcherProps } from "@/wardstack/ui-contract";

/** The switcher's data; the layout adds the action from ./org-switch on the client. */
export type OrganizationChoices = Omit<OrganizationSwitcherProps, "action">;

/** MULTI-TENANT (server only): the active organization and the others this user is an active member of. */
export async function organizationSwitcher(actor: Actor): Promise<OrganizationChoices | undefined> {
  const organizations = await tenancy.listOrganizations(actor.userId);
  const current = organizations.find((o) => o.id === actor.organizationId);
  if (!current) return undefined;
  return {
    current: { id: current.id, name: current.name },
    options: organizations.map((o) => ({ id: o.id, name: o.name })),
  };
}
