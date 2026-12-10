"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppShell } from "@/ui";
import type { AppShellProps } from "@/wardstack/ui-contract";

/**
 * The sidebar's active item has to follow the URL on the client: a layout renders
 * once and stays mounted while links navigate, so a path read on the server goes
 * stale after the first click. The layout still decides which items the user may
 * see (on the server); this only marks the current one.
 */
export function AppShellWithNav({ nav, ...props }: Omit<AppShellProps, "LinkComponent">) {
  const pathname = usePathname();
  const items = nav.map((item) => ({
    ...item,
    active: pathname === item.href || pathname.startsWith(`${item.href}/`),
  }));
  return <AppShell {...props} nav={items} LinkComponent={Link} />;
}
