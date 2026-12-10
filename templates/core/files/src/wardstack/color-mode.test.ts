import { describe, expect, it } from "vitest";
import { applyColorMode, colorModeAttributes, colorModeCookie, colorModeOptions, COLOR_MODE_COOKIE, parseColorMode } from "./color-mode";

describe("color mode choice", () => {
  it("accepts only light and dark", () => {
    expect(parseColorMode("light")).toBe("light");
    expect(parseColorMode("dark")).toBe("dark");
    for (const bad of [undefined, null, "", "system", "DARK", '"><script>', "dark; Path=/", 1]) expect(parseColorMode(bad)).toBeNull();
  });

  it("puts a choice on <html> as data-theme, and nothing without one", () => {
    expect(colorModeAttributes("dark")).toEqual({ "data-theme": "dark" });
    expect(colorModeAttributes(null)).toEqual({});
  });

  it("remembers a choice for a year and deletes the cookie for the default", () => {
    expect(colorModeCookie("dark", false)).toBe(`${COLOR_MODE_COOKIE}=dark; Path=/; SameSite=Lax; Max-Age=31536000`);
    expect(colorModeCookie(null, false)).toBe(`${COLOR_MODE_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`);
    expect(colorModeCookie("light", true)).toMatch(/; Secure$/);
  });

  it("applies a choice to the page and the cookie", () => {
    const attributes = new Map<string, string>();
    const doc = {
      cookie: "",
      location: { protocol: "https:" },
      documentElement: {
        setAttribute: (k: string, v: string) => attributes.set(k, v),
        removeAttribute: (k: string) => attributes.delete(k),
      },
    };
    applyColorMode("dark", doc as unknown as Document);
    expect(attributes.get("data-theme")).toBe("dark");
    expect(doc.cookie).toMatch(/^ws_theme=dark; .*; Secure$/);
    applyColorMode(null, doc as unknown as Document);
    expect(attributes.has("data-theme")).toBe(false);
    expect(doc.cookie).toMatch(/Max-Age=0/);
  });

  it("labels the default after the configured mode", () => {
    expect(colorModeOptions("system").map((o) => o.label)).toEqual(["System", "Light", "Dark"]);
    expect(colorModeOptions("light")[0]).toEqual({ value: "", label: "Default (light)" });
  });
});
