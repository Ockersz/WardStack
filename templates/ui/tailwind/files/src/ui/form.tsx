import type {
  CheckboxProps,
  FieldProps,
  FieldsetProps,
  InputProps,
  SelectProps,
  TextareaProps,
} from "@/wardstack/ui-contract";
import { cn } from "./cn";

const control =
  "block w-full rounded-ws border border-line-strong bg-surface px-3 py-2 text-sm shadow-sm " +
  "placeholder:text-fg-faint focus:border-primary-text focus:outline-none focus:ring-1 focus:ring-primary-text " +
  "disabled:cursor-not-allowed disabled:bg-disabled disabled:text-fg-muted " +
  "aria-invalid:border-danger";

export function Input({ className, ...rest }: InputProps) {
  return <input className={cn(control, "h-10", className)} {...rest} />;
}

export function Textarea({ className, rows = 3, ...rest }: TextareaProps) {
  return <textarea rows={rows} className={cn(control, className)} {...rest} />;
}

export function Select({ options, placeholder, className, ...rest }: SelectProps) {
  return (
    <select className={cn(control, "h-10", className)} {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Checkbox({ label, className, id, ...rest }: CheckboxProps) {
  const box = (
    <input
      id={id}
      type="checkbox"
      className={cn(
        "size-4 rounded border-line-strong accent-[var(--ws-primary)] disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
      {...rest}
    />
  );
  if (!label) return box;
  return (
    <label htmlFor={id} className="inline-flex items-center gap-2 text-sm text-fg-body">
      {box}
      <span>{label}</span>
    </label>
  );
}

export function Field({ label, htmlFor, hint, error, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-fg-body">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-fg-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Fieldset({ legend, description, disabled, children }: FieldsetProps) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4 disabled:opacity-90">
      {legend && <legend className="mb-1 text-sm font-semibold text-fg">{legend}</legend>}
      {description && <p className="-mt-2 text-sm text-fg-muted">{description}</p>}
      {children}
    </fieldset>
  );
}
