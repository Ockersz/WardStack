import type { Actor } from "@/wardstack/permissions";
import type { OrganizationSwitcherProps } from "@/wardstack/ui-contract";

/** SINGLE organization: there is nothing to switch, so the shell shows no switcher. */
export async function organizationSwitcher(_actor: Actor): Promise<OrganizationSwitcherProps | undefined> {
  return undefined;
}
