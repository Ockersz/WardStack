import { themeToCssText } from "@/wardstack/theme";
import type { ThemeProviderProps } from "@/wardstack/ui-contract";
import { UiCacheProvider } from "./cache-provider";
import { ColorModeProvider } from "./color-mode";
import { MuiRoot } from "./mui-root";

/**
 * Render once, in the root layout. Injects wardstack.config.ts as :root --ws-*
 * CSS variables (like every UI adapter) and provides the MUI theme built from
 * the same config. `./cache-provider` comes from the framework pair folder.
 */
export function ThemeProvider({ colorMode, children }: ThemeProviderProps) {
  return (
    <>
      <style id="wardstack-theme" dangerouslySetInnerHTML={{ __html: themeToCssText() }} />
      <UiCacheProvider>
        <MuiRoot>
          <ColorModeProvider choice={colorMode}>{children}</ColorModeProvider>
        </MuiRoot>
      </UiCacheProvider>
    </>
  );
}
