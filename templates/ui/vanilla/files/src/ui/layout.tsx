import type { GridProps, InlineProps, PageHeaderProps, StackProps, TextProps } from "@/wardstack/ui-contract";
import { cx } from "./cx";

export function Stack({ gap = "md", children }: StackProps) {
  return <div className={cx("ws-stack", `ws-gap-${gap}`)}>{children}</div>;
}

export function Inline({ gap = "sm", align = "start", wrap = true, children }: InlineProps) {
  return <div className={cx("ws-inline", `ws-gap-${gap}`, `ws-justify-${align}`, wrap && "ws-inline--wrap")}>{children}</div>;
}

export function Grid({ cols = 2, gap = "md", children }: GridProps) {
  return <div className={cx("ws-grid", `ws-grid--${cols}`, `ws-gap-${gap}`)}>{children}</div>;
}

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="ws-page-header">
      <div>
        <h1 className="ws-page-header__title">{title}</h1>
        {description && <p className="ws-page-header__description">{description}</p>}
      </div>
      {actions && <div className="ws-page-header__actions">{actions}</div>}
    </div>
  );
}

export function Text({ tone = "default", size = "sm", weight = "normal", mono, children }: TextProps) {
  return (
    <span className={cx("ws-text", `ws-text--${tone}`, `ws-text--${size}`, `ws-text--${weight}`, mono && "ws-text--mono")}>
      {children}
    </span>
  );
}
