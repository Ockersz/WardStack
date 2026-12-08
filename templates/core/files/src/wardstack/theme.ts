import { wardstackConfig, type WardstackConfig } from "../../wardstack.config";

export { wardstackConfig };
export type { WardstackConfig };

/**
 * Maps wardstack.config.ts to CSS custom properties. Every UI adapter starts
 * from these variables: Tailwind maps them into @theme, MUI reads them into
 * createTheme, vanilla CSS uses var(--ws-*) directly.
 */
export function themeToCssVariables(theme: WardstackConfig["theme"] = wardstackConfig.theme): Record<string, string> {
  return {
    "--ws-primary": theme.primary,
    "--ws-primary-foreground": theme.primaryForeground,
    "--ws-sidebar-bg": theme.sidebarBg,
    "--ws-sidebar-foreground": theme.sidebarForeground,
    "--ws-accent": theme.accent,
    "--ws-radius": theme.radius,
    "--ws-table-cell-y": theme.denseTables ? "0.375rem" : "0.75rem",
  };
}

/** `:root{...}` CSS text. Values come from our own config file, never from user input. */
export function themeToCssText(theme: WardstackConfig["theme"] = wardstackConfig.theme): string {
  const body = Object.entries(themeToCssVariables(theme))
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
  return `:root{${body}}`;
}

export const brand = {
  name: wardstackConfig.app.name,
  tagline: wardstackConfig.app.tagline,
  logoText: wardstackConfig.app.logoText,
  logoUrl: wardstackConfig.app.logoUrl,
};
