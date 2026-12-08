import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ThemeProvider } from "@/ui";
import "@/ui/styles.css";
import { brand } from "@/wardstack/theme";

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s · ${brand.name}` },
  description: brand.tagline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
