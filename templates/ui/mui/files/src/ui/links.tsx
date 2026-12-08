import type { ReactNode } from "react";
import type { LinkButtonProps, LinkComponent, TextLinkProps } from "@/wardstack/ui-contract";
import { ButtonFace, TextLinkFace } from "./link-faces";

/*
 * No "use client" here on purpose: pages pass `LinkComponent={Link}` from
 * server components, and functions cannot cross into client components.
 * The <a> is rendered here; the MUI-themed look comes from ./link-faces.
 */

export function Anchor({
  href,
  className,
  current,
  LinkComponent,
  children,
}: {
  href: string;
  className: string;
  current?: boolean;
  LinkComponent?: LinkComponent;
  children: ReactNode;
}) {
  const ariaCurrent = current ? ("page" as const) : undefined;
  return LinkComponent ? (
    <LinkComponent href={href} className={className} aria-current={ariaCurrent}>
      {children}
    </LinkComponent>
  ) : (
    <a href={href} className={className} aria-current={ariaCurrent}>
      {children}
    </a>
  );
}

export function LinkButton({ href, children, variant = "primary", size = "md", LinkComponent }: LinkButtonProps) {
  return (
    <Anchor href={href} className="ws-link" LinkComponent={LinkComponent}>
      <ButtonFace variant={variant} size={size}>
        {children}
      </ButtonFace>
    </Anchor>
  );
}

export function TextLink({ href, children, LinkComponent }: TextLinkProps) {
  return (
    <Anchor href={href} className="ws-link" LinkComponent={LinkComponent}>
      <TextLinkFace>{children}</TextLinkFace>
    </Anchor>
  );
}
