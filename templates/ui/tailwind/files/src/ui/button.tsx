import type { ButtonProps, ButtonVariant, LinkButtonProps, Size, TextLinkProps } from "@/wardstack/ui-contract";
import { cn } from "./cn";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-foreground hover:opacity-90",
  secondary: "border border-line-strong bg-surface text-fg hover:bg-surface-muted",
  ghost: "text-fg-body hover:bg-surface-hover",
  danger: "bg-danger text-danger-foreground hover:bg-danger-hover",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-sm",
};

export function buttonClasses(variant: ButtonVariant = "primary", size: Size = "md") {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-ws font-medium transition",
    "disabled:pointer-events-none disabled:opacity-50",
    variants[variant],
    sizes[size],
  );
}

export function Button({ variant, size, className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={cn(buttonClasses(variant, size), className)} {...rest} />;
}

export function LinkButton({ href, children, variant, size, LinkComponent }: LinkButtonProps) {
  const className = buttonClasses(variant, size);
  if (LinkComponent) {
    return (
      <LinkComponent href={href} className={className}>
        {children}
      </LinkComponent>
    );
  }
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

export function TextLink({ href, children, LinkComponent }: TextLinkProps) {
  const className = "font-medium text-primary-text underline-offset-4 hover:underline";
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
