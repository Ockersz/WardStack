import type { ReactNode } from "react";
import type { AppShellProps, AuthLayoutProps, Brand, LinkComponent, OrganizationSwitcherProps } from "@/wardstack/ui-contract";
import { ColorModeToggle } from "./color-mode";
import { cx } from "./cx";

/*
 * Server-compatible: no "use client", no hooks. Server components pass
 * LinkComponent (e.g. next/link) straight through.
 */

function Logo({ brand }: { brand: Brand }) {
  if (brand.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={brand.logoUrl} alt={brand.name} className="ws-logo ws-logo--image" />;
  }
  return (
    <span aria-hidden className="ws-logo">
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
  const className = cx("ws-nav__link", active && "ws-nav__link--active");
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
      <div className="ws-org">
        <p className="ws-org__label">Organization</p>
        <p className="ws-org__name">{current.name}</p>
      </div>
    );
  }
  return (
    <form action={action} className="ws-org">
      <label htmlFor="ws-organization" className="ws-org__label">
        Organization
      </label>
      <div className="ws-org__row">
        <select id="ws-organization" name="organizationId" defaultValue={current.id} className="ws-org__select">
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <button type="submit" className="ws-org__button">
          Switch
        </button>
      </div>
    </form>
  );
}

export function AppShell({ brand, nav, user, footer, LinkComponent, organization, children }: AppShellProps) {
  return (
    <div className="ws-shell">
      <aside className="ws-sidebar">
        <div className="ws-sidebar__brand">
          <Logo brand={brand} />
          <div className="ws-truncate-box">
            <p className="ws-sidebar__name">{brand.name}</p>
            {brand.tagline && <p className="ws-sidebar__tagline">{brand.tagline}</p>}
          </div>
        </div>
        {organization && <OrganizationSwitcher {...organization} />}
        <nav aria-label="Main" className="ws-nav">
          {nav.map((item) => (
            <NavLink key={item.href} href={item.href} active={item.active} LinkComponent={LinkComponent}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <ColorModeToggle />
        {(user || footer) && (
          <div className="ws-sidebar__footer">
            {user && (
              <div className="ws-truncate-box">
                <p className="ws-sidebar__user">{user.name}</p>
                {user.detail && <p className="ws-sidebar__detail">{user.detail}</p>}
                {!!user.badges?.length && (
                  <div className="ws-sidebar__badges">
                    {user.badges.map((b) => (
                      <span key={b} className="ws-sidebar__badge">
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
      <main className="ws-main">
        <div className="ws-main__inner">{children}</div>
      </main>
    </div>
  );
}

export function AuthLayout({ brand, title, description, footer, children }: AuthLayoutProps) {
  return (
    <div className="ws-auth">
      <div className="ws-auth__inner">
        <div className="ws-auth__brand">
          <Logo brand={brand} />
          <div>
            <p className="ws-auth__name">{brand.name}</p>
            {brand.tagline && <p className="ws-sidebar__tagline">{brand.tagline}</p>}
          </div>
        </div>
        <div className="ws-auth__card">
          <h1 className="ws-auth__title">{title}</h1>
          {description && <p className="ws-auth__description">{description}</p>}
          <div className="ws-auth__body">{children}</div>
        </div>
        {footer && <div className="ws-auth__footer">{footer}</div>}
        <ColorModeToggle />
      </div>
    </div>
  );
}
