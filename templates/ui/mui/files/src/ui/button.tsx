"use client";

import MuiButton, { type ButtonProps as MuiButtonProps } from "@mui/material/Button";
import type { ButtonProps, ButtonVariant, Size } from "@/wardstack/ui-contract";

export const buttonVariants: Record<ButtonVariant, Pick<MuiButtonProps, "variant" | "color">> = {
  primary: { variant: "contained", color: "primary" },
  secondary: { variant: "outlined", color: "inherit" },
  ghost: { variant: "text", color: "inherit" },
  danger: { variant: "contained", color: "error" },
};

export const buttonSizes: Record<Size, MuiButtonProps["size"]> = { sm: "small", md: "medium" };

/** A native <button>: type, name, value, formAction and disabled behave exactly as in HTML. */
export function Button({ variant = "primary", size = "md", type = "button", color: _color, ...rest }: ButtonProps) {
  return <MuiButton type={type} size={buttonSizes[size]} {...buttonVariants[variant]} {...rest} />;
}
