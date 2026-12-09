import type { OrganizationSwitcherProps } from "@/wardstack/ui-contract";

/** SINGLE organization: no switch action. */
export function useOrganizationSwitch(): OrganizationSwitcherProps["action"] | undefined {
  return undefined;
}
