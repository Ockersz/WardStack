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
  "block w-full rounded-ws border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm " +
  "placeholder:text-slate-400 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary " +
  "disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 " +
  "aria-invalid:border-red-500";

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
        "size-4 rounded border-slate-300 accent-[var(--ws-primary)] disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
      {...rest}
    />
  );
  if (!label) return box;
  return (
    <label htmlFor={id} className="inline-flex items-center gap-2 text-sm text-slate-700">
      {box}
      <span>{label}</span>
    </label>
  );
}

export function Field({ label, htmlFor, hint, error, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function Fieldset({ legend, description, disabled, children }: FieldsetProps) {
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4 disabled:opacity-90">
      {legend && <legend className="mb-1 text-sm font-semibold text-slate-900">{legend}</legend>}
      {description && <p className="-mt-2 text-sm text-slate-500">{description}</p>}
      {children}
    </fieldset>
  );
}
