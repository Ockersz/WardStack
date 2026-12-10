import type { ReactNode } from "react";
import type { AppShellProps, AuthLayoutProps, Brand, LinkComponent, OrganizationSwitcherProps } from "@/wardstack/ui-contract";
import { cn } from "./cn";
import { ColorModeToggle } from "./color-mode";

function Logo({ brand }: { brand: Brand }) {
  if (brand.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={brand.logoUrl} alt={brand.name} className="size-9 rounded-ws object-contain" />;
  }
  return (
    <span
      aria-hidden
      className="grid size-9 place-items-center rounded-ws bg-primary text-sm font-bold text-primary-foreground"
    >
      {brand.logoText}
    </span>
  );
}

function NavLink({
  href,
  active,
  children,
  LinkComponent,
}: {
  href: string;
  active?: boolean;
  children: ReactNode;
  LinkComponent?: LinkComponent;
}) {
  const className = cn(
    "block rounded-ws px-3 py-2 text-sm font-medium transition",
    active ? "bg-primary text-primary-foreground" : "text-sidebar-foreground/80 hover:bg-sidebar-foreground/10 hover:text-sidebar-foreground",
  );
  const current = active ? ("page" as const) : undefined;
  return LinkComponent ? (
    <LinkComponent href={href} className={className} aria-current={current}>
      {children}
    </LinkComponent>
  ) : (
    <a href={href} className={className} aria-current={current}>
      {children}
    </a>
  );
}

function OrganizationSwitcher({ current, options, action }: OrganizationSwitcherProps) {
  if (options.length <= 1) {
    return (
      <div className="px-5 pb-4 text-xs">
        <p className="opacity-70">Organization</p>
        <p className="truncate text-sm font-medium">{current.name}</p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-1.5 px-5 pb-4 text-xs">
      <label htmlFor="ws-organization" className="block opacity-70">
        Organization
      </label>
      <div className="flex gap-2">
        <select
          id="ws-organization"
          name="organizationId"
          defaultValue={current.id}
          className="min-w-0 flex-1 rounded-ws border border-sidebar-foreground/20 bg-sidebar-foreground/10 px-2 py-1.5 text-sm text-sidebar-foreground focus:outline-none focus:ring-2 focus:ring-primary"
        >
          {options.map((o) => (
            <option key={o.id} value={o.id} className="text-fg">
              {o.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-ws bg-sidebar-foreground/10 px-2.5 py-1.5 text-sm font-medium hover:bg-sidebar-foreground/20 focus:outline-none focus:ring-2 focus:ring-primary"
        >
          Switch
        </button>
      </div>
    </form>
  );
}

export function AppShell({ brand, nav, user, footer, LinkComponent, organization, children }: AppShellProps) {
  return (
    <div className="min-h-screen md:flex md:bg-[linear-gradient(to_right,var(--ws-sidebar-bg)_var(--ws-sidebar-width),transparent_0)]">
      <aside className="flex flex-col bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:h-screen md:w-(--ws-sidebar-width) md:shrink-0 md:border-r md:border-sidebar-border">
        <div className="flex items-center gap-3 px-5 py-5">
          <Logo brand={brand} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{brand.name}</p>
            {brand.tagline && <p className="truncate text-xs opacity-70">{brand.tagline}</p>}
          </div>
        </div>
        {organization && <OrganizationSwitcher {...organization} />}
        <nav aria-label="Main" className="flex-1 space-y-1 px-3 pb-4">
          {nav.map((item) => (
            <NavLink key={item.href} href={item.href} active={item.active} LinkComponent={LinkComponent}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <ColorModeToggle />
        {(user || footer) && (
          <div className="space-y-3 border-t border-sidebar-foreground/10 px-5 py-4 text-sm">
            {user && (
              <div className="min-w-0">
                <p className="truncate font-medium">{user.name}</p>
                {user.detail && <p className="truncate text-xs opacity-70">{user.detail}</p>}
                {!!user.badges?.length && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {user.badges.map((b) => (
                      <span key={b} className="rounded-full bg-sidebar-foreground/10 px-2 py-0.5 text-[11px] font-medium">
                        {b}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            {footer}
          </div>
        )}
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}

export function AuthLayout({ brand, title, description, footer, children }: AuthLayoutProps) {
  return (
    <div className="ws-auth grid min-h-screen place-items-center bg-sidebar px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3 text-sidebar-foreground">
          <Logo brand={brand} />
          <div>
            <p className="text-lg font-semibold">{brand.name}</p>
            {brand.tagline && <p className="text-xs opacity-70">{brand.tagline}</p>}
          </div>
        </div>
        <div className="rounded-ws bg-surface p-6 shadow-xl sm:p-8">
          <h1 className="text-xl font-semibold text-fg">{title}</h1>
          {description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-6">{footer}</div>}
        <ColorModeToggle />
      </div>
    </div>
  );
}
