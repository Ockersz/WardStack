import { createTheme } from "@mui/material/styles";
import { wardstackConfig, type WardstackConfig } from "@/wardstack/theme";

type ThemeConfig = WardstackConfig["theme"];

/** "0.5rem" -> 8, "6px" -> 6. MUI's shape.borderRadius is in px. */
export function radiusToPx(radius: string): number {
  const match = /^\s*([\d.]+)\s*(rem|px)?\s*$/.exec(radius);
  if (!match) return 8;
  const n = Number.parseFloat(match[1]!);
  return match[2] === "rem" ? n * 16 : n;
}

/** Sidebar colors, straight from wardstack.config.ts. */
export function sidebarColors(theme: ThemeConfig = wardstackConfig.theme) {
  return { bg: theme.sidebarBg, fg: theme.sidebarForeground };
}

/**
 * Builds the MUI theme from wardstack.config.ts. Never hardcode brand colors:
 * everything brand-related comes from the config.
 */
export function createWardstackTheme(theme: ThemeConfig = wardstackConfig.theme) {
  return createTheme({
    palette: {
      primary: { main: theme.primary, contrastText: theme.primaryForeground },
      secondary: { main: theme.accent },
    },
    shape: { borderRadius: radiusToPx(theme.radius) },
    typography: { button: { textTransform: "none", fontWeight: 500 } },
    components: {
      MuiButton: { defaultProps: { disableElevation: true } },
      MuiTableCell: { defaultProps: { size: theme.denseTables ? "small" : "medium" } },
      MuiTable: { defaultProps: { size: theme.denseTables ? "small" : "medium" } },
    },
  });
}
