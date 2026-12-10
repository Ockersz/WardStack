import { describe, expect, it } from "vitest";
import { wardstackConfig } from "@/wardstack/theme";
import { createWardstackTheme } from "./mui-theme";

const config = (colorMode: "light" | "dark" | "system") => ({ ...wardstackConfig.theme, colorMode });
const keys = (sheets: object[]) => sheets.flatMap((s) => Object.keys(s));

describe("MUI color schemes", () => {
  it("system: dark variables follow <html data-theme> and, without it, the OS", () => {
    const sheets = createWardstackTheme(config("system")).generateStyleSheets() as Record<string, Record<string, unknown>>[];
    expect(keys(sheets)).toEqual(expect.arrayContaining([":root", ':root[data-theme="dark"]', "@media (prefers-color-scheme: dark)"]));
    const schemes = sheets.at(-1)!;
    expect(schemes[":root"]!.colorScheme).toBe("light");
    expect((schemes['@media (prefers-color-scheme: dark)'] as Record<string, Record<string, unknown>>)[":root:not([data-theme])"]!.colorScheme).toBe("dark");
    // MUI's own media rule for bare :root is gone, so a visitor who picked light stays light.
    expect(sheets.filter((s) => (s["@media (prefers-color-scheme: dark)"] as Record<string, unknown> | undefined)?.[":root"])).toEqual([]);
  });

  it("light: no media query", () => {
    const sheets = createWardstackTheme(config("light")).generateStyleSheets();
    expect(keys(sheets)).not.toContain("@media (prefers-color-scheme: dark)");
  });

  it("applyStyles('dark') uses the same selectors", () => {
    const styles = { color: "red" };
    expect(createWardstackTheme(config("system")).applyStyles("dark", styles)).toEqual({
      '*:where(:root[data-theme="dark"]) &': styles,
      "@media (prefers-color-scheme: dark)": { "*:where(:root:not([data-theme])) &": styles },
    });
  });
});
