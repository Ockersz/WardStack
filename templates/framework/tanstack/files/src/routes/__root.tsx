import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { loadColorMode } from "@/app/color-mode.functions";
import { ThemeProvider } from "@/ui";
import stylesHref from "@/ui/styles.css?url";
import { colorModeAttributes, type ColorModeChoice } from "@/wardstack/color-mode";
import { brand } from "@/wardstack/theme";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: brand.name },
      ...(brand.tagline ? [{ name: "description", content: brand.tagline }] : []),
    ],
    links: [{ rel: "stylesheet", href: stylesHref }],
  }),
  // The Theme menu switches the page in the browser; the server only needs the
  // cookie for the first render (and after a reload), so it is loaded once.
  loader: () => loadColorMode(),
  staleTime: Number.POSITIVE_INFINITY,
  component: RootComponent,
});

function RootComponent() {
  const colorMode = Route.useLoaderData();
  return (
    <RootDocument colorMode={colorMode}>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ colorMode, children }: { colorMode: ColorModeChoice; children: ReactNode }) {
  return (
    <html lang="en" {...colorModeAttributes(colorMode)}>
      <head>
        <HeadContent />
      </head>
      <body>
        <ThemeProvider colorMode={colorMode}>{children}</ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}
