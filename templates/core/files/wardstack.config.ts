/**
 * Single-file branding.
 *
 * Every UI adapter turns `theme` into CSS custom properties (--ws-*) at boot,
 * so editing this file rebrands login, sidebar, buttons, tables and forms.
 * Do not hardcode colors, radii or the app name anywhere else.
 */
export const wardstackConfig = {
  app: {
    name: "%%BRAND_NAME%%",
    tagline: "Operations portal",
    logoText: "%%LOGO_TEXT%%",
    /** Optional path under /public, e.g. "/logo.svg". Falls back to logoText. */
    logoUrl: null as string | null,
  },
  theme: {
    primary: "%%PRIMARY%%",
    primaryForeground: "%%PRIMARY_FOREGROUND%%",
    sidebarBg: "%%SIDEBAR_BG%%",
    sidebarForeground: "%%SIDEBAR_FOREGROUND%%",
    accent: "#f59e0b",
    /** Global border radius. */
    radius: "0.5rem",
    /** Compact table rows for data-heavy screens. */
    denseTables: true,
  },
} as const;

export type WardstackConfig = typeof wardstackConfig;
