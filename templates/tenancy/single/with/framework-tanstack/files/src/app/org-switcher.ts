import type { Actor } from "@/wardstack/permissions";
import type { OrganizationSwitcherProps } from "@/wardstack/ui-contract";

/** The switcher's data; the layout adds the action from ./org-switch on the client. */
export type OrganizationChoices = Omit<OrganizationSwitcherProps, "action">;

/** SINGLE organization: there is nothing to switch, so the shell shows no switcher. */
export async function organizationSwitcher(_actor: Actor): Promise<OrganizationChoices | undefined> {
  return undefined;
}
