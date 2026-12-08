"use client";

import { alpha, styled } from "@mui/material/styles";
import type { ButtonVariant, Size } from "@/wardstack/ui-contract";

/*
 * The visible part of links. The <a> itself is rendered by the framework's
 * LinkComponent in ./links.tsx (a server-compatible module): a component
 * function cannot be passed into a client component, so links wrap these
 * MUI-themed faces instead. Hover/focus follow the parent <a> (class ws-link).
 */

type FaceProps = { variant: ButtonVariant; size: Size };

export const ButtonFace = styled("span", {
  shouldForwardProp: (prop) => prop !== "variant" && prop !== "size",
})<FaceProps>(({ theme, variant, size }) => {
  const palette = {
    primary: { bg: theme.palette.primary.main, fg: theme.palette.primary.contrastText, hover: theme.palette.primary.dark, border: "transparent" },
    danger: { bg: theme.palette.error.main, fg: theme.palette.error.contrastText, hover: theme.palette.error.dark, border: "transparent" },
    secondary: { bg: "transparent", fg: theme.palette.text.primary, hover: theme.palette.action.hover, border: alpha(theme.palette.text.primary, 0.23) },
    ghost: { bg: "transparent", fg: theme.palette.text.primary, hover: theme.palette.action.hover, border: "transparent" },
  }[variant];
  return {
    ...theme.typography.button,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing(1),
    minWidth: 64,
    boxSizing: "border-box",
    border: `1px solid ${palette.border}`,
    borderRadius: theme.shape.borderRadius,
    padding: size === "sm" ? "3px 9px" : "5px 15px",
    fontSize: theme.typography.pxToRem(size === "sm" ? 13 : 14),
    backgroundColor: palette.bg,
    color: palette.fg,
    transition: theme.transitions.create(["background-color", "border-color"], { duration: theme.transitions.duration.short }),
    "a:hover > &": { backgroundColor: palette.hover },
  };
});

export const TextLinkFace = styled("span")(({ theme }) => ({
  color: theme.palette.primary.main,
  fontWeight: 500,
  textUnderlineOffset: 4,
  "a:hover > &": { textDecoration: "underline" },
}));
