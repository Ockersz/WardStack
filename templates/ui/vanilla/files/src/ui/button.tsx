import type { ButtonProps, ButtonVariant, LinkButtonProps, Size, TextLinkProps } from "@/wardstack/ui-contract";
import { cx } from "./cx";

export function buttonClasses(variant: ButtonVariant = "primary", size: Size = "md") {
  return cx("ws-button", `ws-button--${variant}`, size === "sm" && "ws-button--sm");
}

export function Button({ variant, size, className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={cx(buttonClasses(variant, size), className)} {...rest} />;
}

/** Server-compatible: renders the framework's link component (e.g. next/link) when given one. */
export function LinkButton({ href, children, variant, size, LinkComponent }: LinkButtonProps) {
  const className = buttonClasses(variant, size);
  return LinkComponent ? (
    <LinkComponent href={href} className={className}>
      {children}
    </LinkComponent>
  ) : (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

export function TextLink({ href, children, LinkComponent }: TextLinkProps) {
  return LinkComponent ? (
    <LinkComponent href={href} className="ws-link">
      {children}
    </LinkComponent>
  ) : (
    <a href={href} className="ws-link">
      {children}
    </a>
  );
}
