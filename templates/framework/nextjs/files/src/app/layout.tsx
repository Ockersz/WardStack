import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { ThemeProvider } from "@/ui";
import "@/ui/styles.css";
import { COLOR_MODE_COOKIE, colorModeAttributes, parseColorMode } from "@/wardstack/color-mode";
import { brand } from "@/wardstack/theme";

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s · ${brand.name}` },
  description: brand.tagline,
};

/**
 * The visitor's light/dark choice (a cookie the Theme menu writes) goes on
 * <html data-theme>, so the server sends the page in the right colors. No
 * choice: the CSS follows theme.colorMode (and the OS in "system" mode).
 */
export default async function RootLayout({ children }: { children: ReactNode }) {
  const colorMode = parseColorMode((await cookies()).get(COLOR_MODE_COOKIE)?.value);
  return (
    <html lang="en" {...colorModeAttributes(colorMode)}>
      <body>
        <ThemeProvider colorMode={colorMode}>{children}</ThemeProvider>
      </body>
    </html>
  );
}
