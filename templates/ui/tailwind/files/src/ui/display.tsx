import type {
  AlertProps,
  BadgeProps,
  CardProps,
  EmptyStateProps,
  TableCellProps,
  TablePartProps,
  TableProps,
  Tone,
} from "@/wardstack/ui-contract";
import { cn } from "./cn";

export function Card({ title, description, actions, children }: CardProps) {
  return (
    <section className="rounded-ws border border-line bg-surface shadow-sm">
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-divider px-5 py-4">
          <div>
            {title && <h2 className="text-base font-semibold text-fg">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
          </div>
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </header>
      )}
      {children !== undefined && <div className="px-5 py-4">{children}</div>}
    </section>
  );
}

export function Table({ children }: TableProps) {
  return (
    <div className="overflow-x-auto rounded-ws border border-line bg-surface shadow-sm">
      <table className="min-w-full divide-y divide-line text-sm">{children}</table>
    </div>
  );
}

export function THead({ children }: TablePartProps) {
  return <thead className="bg-surface-muted">{children}</thead>;
}

export function TBody({ children }: TablePartProps) {
  return <tbody className="divide-y divide-divider">{children}</tbody>;
}

export function Tr({ children }: TablePartProps) {
  return <tr className="hover:bg-surface-muted/60">{children}</tr>;
}

const align = { left: "text-left", center: "text-center", right: "text-right" } as const;

export function Th({ children, align: a = "left", colSpan }: TableCellProps) {
  return (
    <th
      scope="col"
      colSpan={colSpan}
      className={cn("px-4 py-cell-y text-xs font-semibold uppercase tracking-wide text-fg-muted", align[a])}
    >
      {children}
    </th>
  );
}

export function Td({ children, align: a = "left", colSpan }: TableCellProps) {
  return (
    <td colSpan={colSpan} className={cn("px-4 py-cell-y align-middle text-fg-body", align[a])}>
      {children}
    </td>
  );
}

const badgeTones: Record<Tone, string> = {
  neutral: "bg-tone-neutral text-tone-neutral-fg ring-tone-neutral-line",
  info: "bg-tone-info text-tone-info-fg ring-tone-info-line",
  success: "bg-tone-success text-tone-success-fg ring-tone-success-line",
  warning: "bg-tone-warning text-tone-warning-fg ring-tone-warning-line",
  danger: "bg-tone-danger text-tone-danger-fg ring-tone-danger-line",
};

export function Badge({ tone = "neutral", children }: BadgeProps) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", badgeTones[tone])}>
      {children}
    </span>
  );
}

const alertTones: Record<Tone, string> = {
  neutral: "border-tone-neutral-line bg-tone-neutral text-tone-neutral-fg",
  info: "border-tone-info-line bg-tone-info text-tone-info-fg",
  success: "border-tone-success-line bg-tone-success text-tone-success-fg",
  warning: "border-tone-warning-line bg-tone-warning text-tone-warning-fg",
  danger: "border-tone-danger-line bg-tone-danger text-tone-danger-fg",
};

export function Alert({ tone = "info", title, children }: AlertProps) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("rounded-ws border px-4 py-3 text-sm", alertTones[tone])}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? "mt-1" : undefined}>{children}</div>}
    </div>
  );
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="rounded-ws border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
      <p className="text-sm font-semibold text-fg">{title}</p>
      {description && <p className="mt-1 text-sm text-fg-muted">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
