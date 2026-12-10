import { wardstackConfig, type WardstackConfig } from "../../wardstack.config";
import { withContrast } from "./color";

export { wardstackConfig };
export type { WardstackConfig };

export type ColorModeSetting = WardstackConfig["theme"]["colorMode"];

/** The theme section of wardstack.config.ts, widened from its literal values (for tests and other brands). */
export interface ThemeSettings {
  primary: string;
  primaryForeground: string;
  sidebarBg: string;
  sidebarForeground: string;
  accent: string;
  radius: string;
  denseTables: boolean;
  colorMode: ColorModeSetting;
  colorModeToggle: boolean;
}
export type ColorScheme = "light" | "dark";
export const COLOR_SCHEMES: readonly ColorScheme[] = ["light", "dark"];

/** Background, text and border of a status badge or alert. */
export interface ToneColors {
  bg: string;
  text: string;
  border: string;
}

/**
 * The neutral and status colors every UI kit uses: page background,
 * surfaces, borders, text and the status tones, for light and dark pages.
 * The brand colors are in wardstack.config.ts; these are the colors around
 * them. Each kit reads them as --ws-* CSS variables (MUI also reads this
 * object to build its palette), so the kits look alike and never hardcode a
 * gray.
 */
export interface NeutralPalette {
  bg: string;
  surface: string;
  surfaceMuted: string;
  surfaceHover: string;
  border: string;
  /** Input and checkbox borders: 3:1 against the page (WCAG 1.4.11). */
  borderStrong: string;
  divider: string;
  text: string;
  textBody: string;
  textMuted: string;
  /** Placeholders. Still 4.5:1. */
  textFaint: string;
  disabledBg: string;
  danger: string;
  dangerHover: string;
  dangerForeground: string;
  /** Edge between the sidebar and the page. */
  sidebarBorder: string;
  shadowSm: string;
  shadowLg: string;
  tones: Record<"neutral" | "info" | "success" | "warning" | "danger", ToneColors>;
}

export const neutralPalette: Record<ColorScheme, NeutralPalette> = {
  light: {
    bg: "#f8fafc",
    surface: "#ffffff",
    surfaceMuted: "#f8fafc",
    surfaceHover: "#f1f5f9",
    border: "#e2e8f0",
    borderStrong: "#8591a4",
    divider: "#f1f5f9",
    text: "#0f172a",
    textBody: "#334155",
    textMuted: "#64748b",
    textFaint: "#687387",
    disabledBg: "#f1f5f9",
    danger: "#dc2626",
    dangerHover: "#b91c1c",
    dangerForeground: "#ffffff",
    sidebarBorder: "transparent",
    shadowSm: "0 1px 2px rgb(15 23 42 / 0.06)",
    shadowLg: "0 20px 25px -5px rgb(15 23 42 / 0.2), 0 8px 10px -6px rgb(15 23 42 / 0.15)",
    tones: {
      neutral: { bg: "#f1f5f9", text: "#334155", border: "#e2e8f0" },
      info: { bg: "#f0f9ff", text: "#075985", border: "#bae6fd" },
      success: { bg: "#ecfdf5", text: "#065f46", border: "#a7f3d0" },
      warning: { bg: "#fffbeb", text: "#92400e", border: "#fde68a" },
      danger: { bg: "#fef2f2", text: "#991b1b", border: "#fecaca" },
    },
  },
  dark: {
    bg: "#0b1120",
    surface: "#131c2e",
    surfaceMuted: "#182235",
    surfaceHover: "#243047",
    border: "#2a364b",
    borderStrong: "#6b7a92",
    divider: "#1f2a3d",
    text: "#f1f5f9",
    textBody: "#cbd5e1",
    textMuted: "#94a3b8",
    textFaint: "#8b97ab",
    disabledBg: "#1a2333",
    danger: "#f87171",
    dangerHover: "#fca5a5",
    dangerForeground: "#1c0606",
    sidebarBorder: "#26324a",
    shadowSm: "0 1px 2px rgb(0 0 0 / 0.4)",
    shadowLg: "0 20px 25px -5px rgb(0 0 0 / 0.5), 0 8px 10px -6px rgb(0 0 0 / 0.4)",
    tones: {
      neutral: { bg: "#273449", text: "#e2e8f0", border: "#3b4a63" },
      info: { bg: "#0c2a44", text: "#7dd3fc", border: "#1c4f75" },
      success: { bg: "#06291f", text: "#6ee7b7", border: "#14583f" },
      warning: { bg: "#33230a", text: "#fcd34d", border: "#6b4a12" },
      danger: { bg: "#3a1215", text: "#fca5a5", border: "#7a2a2e" },
    },
  },
};

const kebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** --ws-bg, --ws-text-muted, --ws-success-bg, ... */
export function paletteToCssVariables(palette: NeutralPalette): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(palette)) {
    if (typeof value === "string") vars[`--ws-${kebab(key)}`] = value;
  }
  for (const [tone, colors] of Object.entries(palette.tones)) {
    for (const [part, value] of Object.entries(colors)) vars[`--ws-${tone}-${part}`] = value;
  }
  return vars;
}

/**
 * The brand color for text and focus rings on this scheme's surfaces: the
 * configured primary if it reaches 4.5:1, otherwise lightened (dark pages) or
 * darkened (light pages) just enough. Buttons keep the configured primary.
 */
export function primaryTextColor(scheme: ColorScheme, theme: ThemeSettings = wardstackConfig.theme): string {
  return withContrast(theme.primary, neutralPalette[scheme].surface, 4.5);
}

/** Variables that do not change with the color mode. */
export function themeToCssVariables(theme: ThemeSettings = wardstackConfig.theme): Record<string, string> {
  return {
    "--ws-primary": theme.primary,
    "--ws-primary-foreground": theme.primaryForeground,
    "--ws-sidebar-bg": theme.sidebarBg,
    "--ws-sidebar-foreground": theme.sidebarForeground,
    "--ws-accent": theme.accent,
    "--ws-radius": theme.radius,
    "--ws-table-cell-y": theme.denseTables ? "0.375rem" : "0.75rem",
    "--ws-sidebar-width": "16rem",
  };
}

/** Variables for one color scheme: the palette, the readable primary and `color-scheme`. */
export function schemeCssVariables(scheme: ColorScheme, theme: ThemeSettings = wardstackConfig.theme): Record<string, string> {
  return {
    "color-scheme": scheme,
    ...paletteToCssVariables(neutralPalette[scheme]),
    "--ws-primary-text": primaryTextColor(scheme, theme),
  };
}

/** Every --ws-* variable name a UI kit may use. */
export function allCssVariableNames(theme: ThemeSettings = wardstackConfig.theme): string[] {
  return [...Object.keys(themeToCssVariables(theme)), ...Object.keys(schemeCssVariables("light", theme))].filter((k) => k.startsWith("--"));
}

/** A CSS rule (`{ "--ws-bg": "#fff" }`) or an at-rule holding rules. */
export type CssRules<T = Record<string, string>> = Record<string, T | Record<string, T>>;

/**
 * Where each color scheme's declarations go. The default comes from
 * `colorMode`; `<html data-theme="light|dark">` always wins (a visitor's
 * choice), and in "system" mode a page without the attribute follows the
 * operating system through a media query, so no script is needed. MUI uses
 * the same selectors for its own variables (src/ui/mui-theme.ts).
 */
export function colorSchemeRules<T>(light: T, dark: T, mode: ColorModeSetting = wardstackConfig.theme.colorMode): CssRules<T> {
  if (mode === "dark") return { ":root": dark, ':root[data-theme="light"]': light };
  const rules: CssRules<T> = { ":root": light, ':root[data-theme="dark"]': dark };
  if (mode === "system") rules["@media (prefers-color-scheme: dark)"] = { ":root:not([data-theme])": dark };
  return rules;
}

/**
 * When one scheme applies, as root selectors with an optional media query:
 * the same logic as colorSchemeRules, for styles that change with the scheme
 * (MUI's theme.applyStyles("dark", ...)).
 */
export function colorSchemeConditions(
  scheme: ColorScheme,
  mode: ColorModeSetting = wardstackConfig.theme.colorMode,
): { media?: string; selector: string }[] {
  const other: ColorScheme = scheme === "light" ? "dark" : "light";
  if (mode === "system")
    return [{ selector: `:root[data-theme="${scheme}"]` }, { media: `(prefers-color-scheme: ${scheme})`, selector: ":root:not([data-theme])" }];
  if (mode === scheme) return [{ selector: `:root:not([data-theme="${other}"])` }];
  return [{ selector: `:root[data-theme="${scheme}"]` }];
}

function declarations(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
}

/** The theme's CSS text. Values come from our own config file, never from user input. */
export function themeToCssText(theme: ThemeSettings = wardstackConfig.theme): string {
  const rules = colorSchemeRules(schemeCssVariables("light", theme), schemeCssVariables("dark", theme), theme.colorMode);
  const schemes = Object.entries(rules)
    .map(([selector, body]) =>
      selector.startsWith("@")
        ? `${selector}{${Object.entries(body as Record<string, Record<string, string>>)
            .map(([s, vars]) => `${s}{${declarations(vars)}}`)
            .join("")}}`
        : `${selector}{${declarations(body as Record<string, string>)}}`,
    )
    .join("");
  return `:root{${declarations(themeToCssVariables(theme))}}${schemes}`;
}

export const brand = {
  name: wardstackConfig.app.name,
  tagline: wardstackConfig.app.tagline,
  logoText: wardstackConfig.app.logoText,
  logoUrl: wardstackConfig.app.logoUrl,
};
