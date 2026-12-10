"use client";

import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { applyColorMode, colorModeOptions, parseColorMode, showColorModeToggle, type ColorModeChoice } from "@/wardstack/color-mode";
import type { ColorModeToggleProps } from "@/wardstack/ui-contract";

const ColorModeContext = createContext<ColorModeChoice>(null);

// In the sidebar a row under the nav; under the login card (AuthLayout) centered.
const MODE_CLASS = "flex items-center gap-2 px-5 pb-4 text-xs text-sidebar-foreground in-[.ws-auth]:mt-6 in-[.ws-auth]:justify-center in-[.ws-auth]:px-0 in-[.ws-auth]:pb-0";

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
    <div className={MODE_CLASS}>
      <label htmlFor={id} className="opacity-70">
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
        className="min-w-0 rounded-ws border border-sidebar-foreground/20 bg-sidebar-foreground/10 px-2 py-1.5 text-sm text-sidebar-foreground focus:outline-none focus:ring-2 focus:ring-primary"
      >
        {colorModeOptions().map((o) => (
          <option key={o.value} value={o.value} className="text-fg">
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
