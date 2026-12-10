"use client";

import Box from "@mui/material/Box";
import NativeSelect from "@mui/material/NativeSelect";
import OutlinedInput from "@mui/material/OutlinedInput";
import { alpha } from "@mui/material/styles";
import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { applyColorMode, colorModeOptions, parseColorMode, showColorModeToggle, type ColorModeChoice } from "@/wardstack/color-mode";
import type { ColorModeToggleProps } from "@/wardstack/ui-contract";
import { sidebarColors } from "./mui-theme";

const sidebar = sidebarColors();
const overlay = (amount: number) => alpha(sidebar.fg, amount);

const ColorModeContext = createContext<ColorModeChoice>(null);

/** Gives the Theme menu the visitor's choice as the server saw it (from ThemeProvider). */
export function ColorModeProvider({ choice, children }: { choice: ColorModeChoice; children: ReactNode }) {
  return <ColorModeContext.Provider value={choice}>{children}</ColorModeContext.Provider>;
}

/** The Theme menu on the sidebar color: a row in the sidebar, or centered under the login card. */
export function ColorModeMenu({ centered = false }: { centered?: boolean }) {
  const initial = useContext(ColorModeContext);
  const [choice, setChoice] = useState(initial);
  const id = useId();
  if (!showColorModeToggle()) return null;
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1,
        color: sidebar.fg,
        fontSize: "0.75rem",
        ...(centered ? { justifyContent: "center", mt: 3 } : { px: 2.5, pb: 2 }),
      }}
    >
      <Box component="label" htmlFor={id} sx={{ opacity: 0.7 }}>
        Theme
      </Box>
      <NativeSelect
        id={id}
        value={choice ?? ""}
        onChange={(e) => {
          const next = parseColorMode(e.target.value);
          setChoice(next);
          applyColorMode(next);
        }}
        input={<OutlinedInput size="small" />}
        sx={{
          minWidth: 0,
          color: "inherit",
          bgcolor: overlay(0.08),
          fontSize: "0.875rem",
          "& .MuiNativeSelect-icon": { color: "inherit" },
          "& .MuiOutlinedInput-notchedOutline": { borderColor: overlay(0.25) },
          "& option": { color: "text.primary", bgcolor: "background.paper" },
        }}
      >
        {colorModeOptions().map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </NativeSelect>
    </Box>
  );
}

export function ColorModeToggle(_props: ColorModeToggleProps) {
  return <ColorModeMenu />;
}
