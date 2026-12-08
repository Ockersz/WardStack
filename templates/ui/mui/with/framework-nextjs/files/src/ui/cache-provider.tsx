import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import type { ReactNode } from "react";

/**
 * Next.js App Router glue for MUI: collects Emotion styles during server
 * rendering and inserts them into the HTML, so pages render styled with no
 * flash. Every framework pair of the MUI adapter provides this file with the
 * same export; src/ui/ itself never imports a framework.
 */
export function UiCacheProvider({ children }: { children: ReactNode }) {
  return <AppRouterCacheProvider options={{ key: "mui" }}>{children}</AppRouterCacheProvider>;
}
