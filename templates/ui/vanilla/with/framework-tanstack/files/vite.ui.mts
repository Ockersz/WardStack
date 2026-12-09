import type { PluginOption } from "vite";

/** Vite plugins of the UI kit. Vanilla CSS needs none: Vite serves src/ui/styles.css as is. */
export function uiVitePlugins(): PluginOption[] {
  return [];
}
