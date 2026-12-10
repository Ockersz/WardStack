import { wardstackConfig, type WardstackConfig } from "../../wardstack.config";

export { wardstackConfig };
export type { WardstackConfig };

/** Background, text and border of a status badge or alert. */
export interface ToneColors {
  bg: string;
  text: string;
  border: string;
}

/**
 * The neutral and status colors every UI kit uses: page background,
 * surfaces, borders, text and the status tones. The brand colors are in
 * wardstack.config.ts; these are the colors around them. Each kit reads them
 * as --ws-* CSS variables (MUI also reads this object to build its palette),
 * so the kits look alike and never hardcode a gray.
 */
export interface NeutralPalette {
  bg: string;
  surface: string;
  surfaceMuted: string;
  surfaceHover: string;
  border: string;
  borderStrong: string;
  divider: string;
  text: string;
  textBody: string;
  textMuted: string;
  textFaint: string;
  disabledBg: string;
  danger: string;
  dangerHover: string;
  dangerForeground: string;
  shadowSm: string;
  shadowLg: string;
  tones: Record<"neutral" | "info" | "success" | "warning" | "danger", ToneColors>;
}

export const neutralPalette: { light: NeutralPalette } = {
  light: {
    bg: "#f8fafc",
    surface: "#ffffff",
    surfaceMuted: "#f8fafc",
    surfaceHover: "#f1f5f9",
    border: "#e2e8f0",
    borderStrong: "#cbd5e1",
    divider: "#f1f5f9",
    text: "#0f172a",
    textBody: "#334155",
    textMuted: "#64748b",
    textFaint: "#94a3b8",
    disabledBg: "#f1f5f9",
    danger: "#dc2626",
    dangerHover: "#b91c1c",
    dangerForeground: "#ffffff",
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
    "--ws-sidebar-width": "16rem",
    ...paletteToCssVariables(neutralPalette.light),
  };
}

/** `:root{...}` CSS text. Values come from our own config file, never from user input. */
export function themeToCssText(theme: WardstackConfig["theme"] = wardstackConfig.theme): string {
  const body = Object.entries(themeToCssVariables(theme))
    .map(([k, v]) => `${k}:${v}`)
    .join(";");
  return `:root{color-scheme:light;${body}}`;
}

export const brand = {
  name: wardstackConfig.app.name,
  tagline: wardstackConfig.app.tagline,
  logoText: wardstackConfig.app.logoText,
  logoUrl: wardstackConfig.app.logoUrl,
};
