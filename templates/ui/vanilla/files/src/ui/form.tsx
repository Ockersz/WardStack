import type {
  CheckboxProps,
  FieldProps,
  FieldsetProps,
  InputProps,
  SelectProps,
  TextareaProps,
} from "@/wardstack/ui-contract";
import { cx } from "./cx";

export function Input({ className, ...rest }: InputProps) {
  return <input className={cx("ws-control", className)} {...rest} />;
}

export function Textarea({ className, rows = 3, ...rest }: TextareaProps) {
  return <textarea rows={rows} className={cx("ws-control ws-control--textarea", className)} {...rest} />;
}

/** A real <select>, so FormData, disabled fieldsets and Playwright behave like any native form. */
export function Select({ options, placeholder, className, ...rest }: SelectProps) {
  return (
    <select className={cx("ws-control ws-control--select", className)} {...rest}>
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
  const box = <input id={id} type="checkbox" className={cx("ws-checkbox", className)} {...rest} />;
  if (!label) return box;
  return (
    <label htmlFor={id} className="ws-checkbox-label">
      {box}
      <span>{label}</span>
    </label>
  );
}

export function Field({ label, htmlFor, hint, error, children }: FieldProps) {
  return (
    <div className="ws-field">
      <label htmlFor={htmlFor} className="ws-field__label">
        {label}
      </label>
      {children}
      {error ? (
        <p className="ws-field__error" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="ws-field__hint">{hint}</p>
      ) : null}
    </div>
  );
}

/** A real <fieldset disabled>: every control inside is disabled and left out of FormData. */
export function Fieldset({ legend, description, disabled, children }: FieldsetProps) {
  return (
    <fieldset disabled={disabled} className="ws-fieldset">
      {legend && <legend className="ws-fieldset__legend">{legend}</legend>}
      {description && <p className="ws-fieldset__description">{description}</p>}
      {children}
    </fieldset>
  );
}
