"use client";

import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { applyColorMode, colorModeOptions, parseColorMode, showColorModeToggle, type ColorModeChoice } from "@/wardstack/color-mode";
import type { ColorModeToggleProps } from "@/wardstack/ui-contract";

const ColorModeContext = createContext<ColorModeChoice>(null);

/** Gives ColorModeToggle the visitor's choice as the server saw it (from ThemeProvider). */
export function ColorModeProvider({ choice, children }: { choice: ColorModeChoice; children: ReactNode }) {
  return <ColorModeContext.Provider value={choice}>{children}</ColorModeContext.Provider>;
}

/** The Theme menu, shown on the sidebar color (AppShell, AuthLayout). A native <select>. */
export function ColorModeToggle(_props: ColorModeToggleProps) {
  const initial = useContext(ColorModeContext);
  const [choice, setChoice] = useState(initial);
  const id = useId();
  if (!showColorModeToggle()) return null;
  return (
    <div className="ws-mode">
      <label htmlFor={id} className="ws-mode__label">
        Theme
      </label>
      <select
        id={id}
        value={choice ?? ""}
        onChange={(e) => {
          const next = parseColorMode(e.target.value);
          setChoice(next);
          applyColorMode(next);
        }}
        className="ws-org__select ws-mode__select"
      >
        {colorModeOptions().map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
