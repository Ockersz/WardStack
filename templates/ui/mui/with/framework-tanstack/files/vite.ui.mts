import type { PluginOption } from "vite";

/** Vite plugins of the UI kit, used by vite.config.mts. MUI needs none: Emotion styles come from src/ui/cache-provider.tsx. */
export function uiVitePlugins(): PluginOption[] {
  return [];
}
