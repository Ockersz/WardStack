import { themeToCssText } from "@/wardstack/theme";
import type { ThemeProviderProps } from "@/wardstack/ui-contract";
import { ColorModeProvider } from "./color-mode";

/** Injects wardstack.config.ts as :root CSS variables. Render once, in the root layout. */
export function ThemeProvider({ colorMode, children }: ThemeProviderProps) {
  return (
    <>
      <style id="wardstack-theme" dangerouslySetInnerHTML={{ __html: themeToCssText() }} />
      <ColorModeProvider choice={colorMode}>{children}</ColorModeProvider>
    </>
  );
}
