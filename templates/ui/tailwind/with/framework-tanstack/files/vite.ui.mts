import tailwindcss from "@tailwindcss/vite";
import type { PluginOption } from "vite";

/** Vite plugins of the UI kit (Tailwind CSS v4), used by vite.config.mts. */
export function uiVitePlugins(): PluginOption[] {
  return [tailwindcss()];
}
