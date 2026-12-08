import { themeToCssText } from "@/wardstack/theme";
import type { ThemeProviderProps } from "@/wardstack/ui-contract";

/** Injects wardstack.config.ts as :root CSS variables. Render once, in the root layout. */
export function ThemeProvider({ children }: ThemeProviderProps) {
  return (
    <>
      <style id="wardstack-theme" dangerouslySetInnerHTML={{ __html: themeToCssText() }} />
      {children}
    </>
  );
}
