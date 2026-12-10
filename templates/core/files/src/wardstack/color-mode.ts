import { wardstackConfig, type ColorModeSetting, type ColorScheme } from "./theme";

/**
 * A visitor's light/dark choice. It is a UX preference, not a permission:
 * no server check, no audit entry. It lives in a plain cookie (not HttpOnly:
 * the toggle writes it in the browser) so the server can render
 * <html data-theme> and the first paint is already right.
 */
export const COLOR_MODE_COOKIE = "ws_theme";

/** "light" or "dark", or null for "use theme.colorMode from wardstack.config.ts". */
export type ColorModeChoice = ColorScheme | null;

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Allow-list: anything but "light" or "dark" (a tampered cookie included) means no choice. */
export function parseColorMode(value: unknown): ColorModeChoice {
  return value === "light" || value === "dark" ? value : null;
}

/** Attributes for <html>: data-theme when the visitor chose a mode, nothing otherwise. */
export function colorModeAttributes(choice: ColorModeChoice): { "data-theme"?: ColorScheme } {
  return choice ? { "data-theme": choice } : {};
}

/** The Set-Cookie text for document.cookie. No choice deletes the cookie. */
export function colorModeCookie(choice: ColorModeChoice, secure: boolean): string {
  const cookie = `${COLOR_MODE_COOKIE}=${choice ?? ""}; Path=/; SameSite=Lax; Max-Age=${choice ? ONE_YEAR_SECONDS : 0}`;
  return secure ? `${cookie}; Secure` : cookie;
}

/** Browser only: switches the page at once (CSS variables, no reload) and remembers the choice. */
export function applyColorMode(choice: ColorModeChoice, doc: Document = document): void {
  const root = doc.documentElement;
  if (choice) root.setAttribute("data-theme", choice);
  else root.removeAttribute("data-theme");
  doc.cookie = colorModeCookie(choice, doc.location.protocol === "https:");
}

/** Options for the toggle. The empty value is "no choice" (the configured default). */
export function colorModeOptions(mode: ColorModeSetting = wardstackConfig.theme.colorMode): { value: "" | ColorScheme; label: string }[] {
  const defaultLabel = mode === "system" ? "System" : mode === "dark" ? "Default (dark)" : "Default (light)";
  return [
    { value: "", label: defaultLabel },
    { value: "light", label: "Light" },
    { value: "dark", label: "Dark" },
  ];
}

/** Whether AppShell and AuthLayout show the toggle (theme.colorModeToggle). */
export function showColorModeToggle(): boolean {
  return wardstackConfig.theme.colorModeToggle;
}
