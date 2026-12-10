import { createTheme, type PaletteOptions } from "@mui/material/styles";
import {
  colorSchemeConditions,
  colorSchemeRules,
  neutralPalette,
  wardstackConfig,
  type ColorScheme,
  type ThemeSettings,
} from "@/wardstack/theme";

type ThemeConfig = ThemeSettings;
type Css = Record<string, unknown>;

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

/** One color scheme's palette: brand from the config, neutrals and danger from neutralPalette. */
function paletteFor(scheme: ColorScheme, theme: ThemeConfig): PaletteOptions {
  const n = neutralPalette[scheme];
  return {
    primary: { main: theme.primary, contrastText: theme.primaryForeground },
    secondary: { main: theme.accent },
    background: { default: n.bg, paper: n.surface },
    text: { primary: n.text, secondary: n.textMuted, disabled: n.textFaint },
    divider: n.border,
    error: { main: n.danger, dark: n.dangerHover, contrastText: n.dangerForeground },
  };
}

const DARK_MEDIA = "@media (prefers-color-scheme: dark)";

/**
 * MUI writes the light scheme's variables on :root and the dark ones in a
 * prefers-color-scheme media query ("media" selector). We move them to the
 * selectors every kit uses (colorSchemeRules in src/wardstack/theme.ts), so a
 * visitor's choice (<html data-theme>) also switches MUI, with no script.
 */
export function placeSchemeSheets(sheets: Css[], mode: ThemeConfig["colorMode"]): Css[] {
  let light: Css | undefined;
  let dark: Css | undefined;
  const rest: Css[] = [];
  for (const sheet of sheets) {
    const media = sheet[DARK_MEDIA] as Css | undefined;
    const root = sheet[":root"] as Css | undefined;
    if (media?.[":root"]) dark = media[":root"] as Css;
    else if (root?.colorScheme === "light") light = root;
    else rest.push(sheet);
  }
  if (!light || !dark) throw new Error("MUI color scheme styles changed shape: update placeSchemeSheets in src/ui/mui-theme.ts.");
  return [...rest, colorSchemeRules(light, dark, mode)];
}

/** theme.applyStyles("dark", styles), on the same selectors as the variables. */
function applySchemeStyles(mode: ThemeConfig["colorMode"]) {
  return (key: string, styles: Css): Css => {
    if (key !== "light" && key !== "dark") return {};
    const result: Css = {};
    for (const { media, selector } of colorSchemeConditions(key, mode)) {
      // "*:where(...) &" keeps the specificity low, as MUI does.
      const rule = { [`*:where(${selector}) &`]: styles };
      if (media) result[`@media ${media}`] = rule;
      else Object.assign(result, rule);
    }
    return result;
  };
}

/**
 * Builds the MUI theme from wardstack.config.ts and the shared neutral palette,
 * with a light and a dark color scheme as CSS variables. Never hardcode colors:
 * brand values come from the config, grays and the danger color from
 * neutralPalette.
 */
export function createWardstackTheme(theme: ThemeConfig = wardstackConfig.theme) {
  const muiTheme = createTheme({
    cssVariables: { colorSchemeSelector: "media" },
    colorSchemes: { light: { palette: paletteFor("light", theme) }, dark: { palette: paletteFor("dark", theme) } },
    shape: { borderRadius: radiusToPx(theme.radius) },
    typography: { button: { textTransform: "none", fontWeight: 500 } },
    components: {
      MuiButton: { defaultProps: { disableElevation: true } },
      MuiTableCell: { defaultProps: { size: theme.denseTables ? "small" : "medium" } },
      MuiTable: { defaultProps: { size: theme.denseTables ? "small" : "medium" } },
      // No lighter overlay on raised surfaces in dark mode: cards use the shared
      // surface color, like the other kits.
      MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
      // Input borders at 3:1 against the page (WCAG 1.4.11), as in the other kits.
      MuiOutlinedInput: { styleOverrides: { notchedOutline: { borderColor: "var(--ws-border-strong)" } } },
    },
  });
  // With cssVariables, the theme has generateStyleSheets (read by MUI's
  // ThemeProvider); its public type does not declare it.
  const withVars = muiTheme as typeof muiTheme & { generateStyleSheets: () => Css[] };
  const generate = withVars.generateStyleSheets.bind(withVars);
  withVars.generateStyleSheets = () => placeSchemeSheets(generate(), theme.colorMode);
  withVars.applyStyles = applySchemeStyles(theme.colorMode) as typeof muiTheme.applyStyles;
  return withVars;
}
