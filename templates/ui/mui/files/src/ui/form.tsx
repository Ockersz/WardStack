"use client";

import Box from "@mui/material/Box";
import MuiCheckbox from "@mui/material/Checkbox";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import NativeSelect from "@mui/material/NativeSelect";
import OutlinedInput from "@mui/material/OutlinedInput";
import { styled } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";
import type {
  CheckboxProps,
  FieldProps,
  FieldsetProps,
  InputProps,
  SelectProps,
  TextareaProps,
} from "@/wardstack/ui-contract";

/**
 * Splits native attributes into the ones MUI's InputBase handles itself
 * (so its styling knows about them) and everything else, which goes straight
 * onto the native element via slotProps.input (minLength, step, aria-*, ...).
 */
function splitNative<T extends InputHTMLAttributes<HTMLInputElement> | TextareaHTMLAttributes<HTMLTextAreaElement>>(props: T) {
  const { id, name, defaultValue, value, disabled, required, placeholder, autoComplete, autoFocus, readOnly, className: _c, style: _s, color: _color, ...native } =
    props as InputHTMLAttributes<HTMLInputElement>;
  const invalid = native["aria-invalid"] === true || native["aria-invalid"] === "true";
  return {
    top: { id, name, defaultValue, value, disabled, required, placeholder, autoComplete, autoFocus, readOnly, error: invalid },
    native,
  };
}

export function Input({ type, ...rest }: InputProps) {
  const { top, native } = splitNative(rest);
  return <OutlinedInput type={type} size="small" fullWidth {...top} slotProps={{ input: native }} />;
}

export function Textarea({ rows = 3, ...rest }: TextareaProps) {
  const { top, native } = splitNative(rest);
  return (
    <OutlinedInput
      multiline
      rows={rows}
      size="small"
      fullWidth
      {...top}
      slotProps={{ input: native as InputHTMLAttributes<HTMLInputElement> }}
    />
  );
}

/** A real <select> (MUI NativeSelect): FormData, <fieldset disabled> and selectOption() work as in HTML. */
export function Select({ options, placeholder, className: _c, style: _s, color: _color, ...rest }: SelectProps) {
  const { id, name, defaultValue, value, disabled, required, onChange, ...native } = rest;
  return (
    <NativeSelect
      input={<OutlinedInput size="small" />}
      fullWidth
      id={id}
      name={name}
      defaultValue={defaultValue}
      value={value}
      disabled={disabled}
      required={required}
      inputProps={{ ...native, onChange } as SelectProps}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </NativeSelect>
  );
}

/** A real <input type="checkbox">: name, value, (default)checked, disabled and aria-* land on it. */
export function Checkbox({ label, id, name, value, checked, defaultChecked, disabled, required, onChange, className: _c, style: _s, color: _color, ...native }: CheckboxProps) {
  const box = (
    <MuiCheckbox
      id={id}
      name={name}
      value={value}
      checked={checked}
      defaultChecked={defaultChecked}
      disabled={disabled}
      required={required}
      onChange={onChange}
      size="small"
      slotProps={{ input: native as InputHTMLAttributes<HTMLInputElement> }}
    />
  );
  if (!label) return box;
  return <FormControlLabel control={box} label={<Typography variant="body2">{label}</Typography>} />;
}

export function Field({ label, htmlFor, hint, error, children }: FieldProps) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
      <FormLabel htmlFor={htmlFor} sx={{ fontSize: "0.875rem", fontWeight: 500, color: "text.primary" }}>
        {label}
      </FormLabel>
      {children}
      {error ? (
        <FormHelperText error role="alert" sx={{ mx: 0, mt: 0, fontSize: "0.875rem" }}>
          {error}
        </FormHelperText>
      ) : hint ? (
        <FormHelperText sx={{ mx: 0, mt: 0 }}>{hint}</FormHelperText>
      ) : null}
    </Box>
  );
}

/** A real <fieldset>: when disabled, browsers disable and do not submit every control inside. */
const NativeFieldset = styled("fieldset")(({ theme }) => ({
  border: 0,
  margin: 0,
  padding: 0,
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  gap: theme.spacing(2),
}));

export function Fieldset({ legend, description, disabled, children }: FieldsetProps) {
  return (
    <NativeFieldset disabled={disabled}>
      {legend && (
        <Typography component="legend" variant="subtitle2" sx={{ mb: 0.5 }}>
          {legend}
        </Typography>
      )}
      {description && (
        <Typography variant="body2" color="text.secondary">
          {description}
        </Typography>
      )}
      {children}
    </NativeFieldset>
  );
}
