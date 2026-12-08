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
    <section className="rounded-ws border border-slate-200 bg-white shadow-sm">
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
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
    <div className="overflow-x-auto rounded-ws border border-slate-200 bg-white shadow-sm">
      <table className="min-w-full divide-y divide-slate-200 text-sm">{children}</table>
    </div>
  );
}

export function THead({ children }: TablePartProps) {
  return <thead className="bg-slate-50">{children}</thead>;
}

export function TBody({ children }: TablePartProps) {
  return <tbody className="divide-y divide-slate-100">{children}</tbody>;
}

export function Tr({ children }: TablePartProps) {
  return <tr className="hover:bg-slate-50/60">{children}</tr>;
}

const align = { left: "text-left", center: "text-center", right: "text-right" } as const;

export function Th({ children, align: a = "left", colSpan }: TableCellProps) {
  return (
    <th
      scope="col"
      colSpan={colSpan}
      className={cn("px-4 py-cell-y text-xs font-semibold uppercase tracking-wide text-slate-500", align[a])}
    >
      {children}
    </th>
  );
}

export function Td({ children, align: a = "left", colSpan }: TableCellProps) {
  return (
    <td colSpan={colSpan} className={cn("px-4 py-cell-y align-middle text-slate-700", align[a])}>
      {children}
    </td>
  );
}

const badgeTones: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-700 ring-slate-200",
  info: "bg-sky-50 text-sky-700 ring-sky-200",
  success: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  warning: "bg-amber-50 text-amber-800 ring-amber-200",
  danger: "bg-red-50 text-red-700 ring-red-200",
};

export function Badge({ tone = "neutral", children }: BadgeProps) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", badgeTones[tone])}>
      {children}
    </span>
  );
}

const alertTones: Record<Tone, string> = {
  neutral: "border-slate-200 bg-slate-50 text-slate-800",
  info: "border-sky-200 bg-sky-50 text-sky-900",
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  danger: "border-red-200 bg-red-50 text-red-900",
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
    <div className="rounded-ws border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
