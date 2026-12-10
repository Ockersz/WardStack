import type { AppShellProps } from "@/wardstack/ui-contract";
import { ColorModeToggle } from "./color-mode";
import { Anchor } from "./links";
import { NavLinkFace, OrganizationSwitcher, ShellFrame, SidebarBrand, SidebarFooter, SidebarNav } from "./shell-parts";

export { AuthLayout } from "./shell-parts";

/**
 * No "use client" here on purpose: the layout passes `LinkComponent={Link}`
 * from a server component, and functions cannot cross into client components.
 * Links are rendered here; everything MUI lives in ./shell-parts.
 */
export function AppShell({ brand, nav, user, footer, LinkComponent, organization, children }: AppShellProps) {
  return (
    <ShellFrame
      sidebar={
        <>
          <SidebarBrand brand={brand} />
          {organization && <OrganizationSwitcher {...organization} />}
          <SidebarNav>
            {nav.map((item) => (
              <Anchor key={item.href} href={item.href} className="ws-link ws-nav-link" current={item.active} LinkComponent={LinkComponent}>
                <NavLinkFace active={!!item.active}>{item.label}</NavLinkFace>
              </Anchor>
            ))}
          </SidebarNav>
          <ColorModeToggle />
          {(user || footer) && <SidebarFooter user={user}>{footer}</SidebarFooter>}
        </>
      }
    >
      {children}
    </ShellFrame>
  );
}
