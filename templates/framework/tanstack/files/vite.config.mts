import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { uiVitePlugins } from "./vite.ui.mts";

/**
 * TanStack Start on Vite. `npm run dev` listens on PORT (default 3000).
 * Production: `npm run build`, then `npm start` (scripts/serve.mjs).
 * The UI kit adds its own Vite plugins in vite.ui.mts (e.g. Tailwind).
 */
export default defineConfig({
  server: { port: Number(process.env.PORT) || 3000, strictPort: true },
  resolve: { tsconfigPaths: true },
  plugins: [
    ...uiVitePlugins(),
    tanstackStart({ server: { entry: "server-entry.ts" } }),
    // React's plugin must come after TanStack Start's.
    viteReact(),
  ],
});
