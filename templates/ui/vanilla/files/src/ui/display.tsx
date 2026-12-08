import type {
  AlertProps,
  BadgeProps,
  CardProps,
  EmptyStateProps,
  TableCellProps,
  TablePartProps,
  TableProps,
} from "@/wardstack/ui-contract";
import { cx } from "./cx";

export function Card({ title, description, actions, children }: CardProps) {
  return (
    <section className="ws-card">
      {(title || actions) && (
        <header className="ws-card__header">
          <div>
            {title && <h2 className="ws-card__title">{title}</h2>}
            {description && <p className="ws-card__description">{description}</p>}
          </div>
          {actions && <div className="ws-card__actions">{actions}</div>}
        </header>
      )}
      {children !== undefined && <div className="ws-card__body">{children}</div>}
    </section>
  );
}

export function Table({ children }: TableProps) {
  return (
    <div className="ws-table-wrap">
      <table className="ws-table">{children}</table>
    </div>
  );
}

export function THead({ children }: TablePartProps) {
  return <thead>{children}</thead>;
}

export function TBody({ children }: TablePartProps) {
  return <tbody>{children}</tbody>;
}

export function Tr({ children }: TablePartProps) {
  return <tr>{children}</tr>;
}

export function Th({ children, align = "left", colSpan }: TableCellProps) {
  return (
    <th scope="col" colSpan={colSpan} className={cx(`ws-align-${align}`)}>
      {children}
    </th>
  );
}

export function Td({ children, align = "left", colSpan }: TableCellProps) {
  return (
    <td colSpan={colSpan} className={cx(`ws-align-${align}`)}>
      {children}
    </td>
  );
}

export function Badge({ tone = "neutral", children }: BadgeProps) {
  return <span className={cx("ws-badge", `ws-tone-${tone}`)}>{children}</span>;
}

export function Alert({ tone = "info", title, children }: AlertProps) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cx("ws-alert", `ws-tone-${tone}`)}>
      {title && <p className="ws-alert__title">{title}</p>}
      {children && <div className={title ? "ws-alert__body" : undefined}>{children}</div>}
    </div>
  );
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="ws-empty">
      <p className="ws-empty__title">{title}</p>
      {description && <p className="ws-empty__description">{description}</p>}
      {action && <div className="ws-empty__action">{action}</div>}
    </div>
  );
}
