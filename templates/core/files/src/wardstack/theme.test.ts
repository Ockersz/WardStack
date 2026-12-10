import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { contrast, withContrast } from "./color";
import {
  allCssVariableNames,
  colorSchemeConditions,
  colorSchemeRules,
  neutralPalette,
  primaryTextColor,
  themeToCssText,
  wardstackConfig,
  type NeutralPalette,
} from "./theme";

/**
 * Text and background pairs the kits draw, each needing 4.5:1 (WCAG AA,
 * normal text). Disabled inputs (textMuted on disabledBg) are exempt in WCAG.
 */
function textPairs(p: NeutralPalette): [string, string, string][] {
  const pairs: [string, string, string][] = [];
  for (const bg of ["bg", "surface", "surfaceMuted"] as const) {
    for (const fg of ["text", "textBody", "textMuted", "textFaint", "danger"] as const) pairs.push([`${fg} on ${bg}`, p[fg], p[bg]]);
  }
  pairs.push(["textBody on surfaceHover (ghost button)", p.textBody, p.surfaceHover]);
  pairs.push(["dangerForeground on danger", p.dangerForeground, p.danger]);
  pairs.push(["dangerForeground on dangerHover", p.dangerForeground, p.dangerHover]);
  for (const [tone, c] of Object.entries(p.tones)) pairs.push([`${tone} tone text`, c.text, c.bg]);
  return pairs;
}

const failing = (pairs: [string, string, string][], ratio: number) =>
  pairs
    .map(([name, fg, bg]) => [name, contrast(fg, bg)] as const)
    .filter(([, r]) => r < ratio)
    .map(([name, r]) => `${name}: ${r.toFixed(2)}`);

describe("neutral palette", () => {
  for (const [scheme, p] of Object.entries(neutralPalette)) {
    it(`${scheme}: every text color reaches 4.5:1 on its background`, () => {
      expect(failing(textPairs(p), 4.5)).toEqual([]);
    });

    it(`${scheme}: input borders reach 3:1 on the page and surfaces (WCAG 1.4.11)`, () => {
      const pairs: [string, string, string][] = (["bg", "surface", "surfaceMuted"] as const).map((bg) => [`borderStrong on ${bg}`, p.borderStrong, p[bg]]);
      expect(failing(pairs, 3)).toEqual([]);
    });

    it(`${scheme}: has the same keys as the light palette`, () => {
      expect(Object.keys(p).sort()).toEqual(Object.keys(neutralPalette.light).sort());
    });
  }
});

describe("brand color as text", () => {
  const brands = ["#0f766e", "#7c3aed", "#1e3a8a", "#111111", "#facc15", "#f472b6", "#ffffff", "#000000"];
  for (const primary of brands) {
    it(`${primary} reads at 4.5:1 on light and dark surfaces`, () => {
      const theme = { ...wardstackConfig.theme, primary };
      for (const scheme of ["light", "dark"] as const) {
        expect(contrast(primaryTextColor(scheme, theme), neutralPalette[scheme].surface)).toBeGreaterThanOrEqual(4.5);
      }
    });
  }

  it("keeps a brand color that already has the contrast", () => {
    expect(withContrast("#0f766e", "#ffffff")).toBe("#0f766e");
  });
});

describe("color mode rules", () => {
  it("system: light by default, the OS media query for pages without a choice, data-theme wins", () => {
    expect(colorSchemeRules("L", "D", "system")).toEqual({
      ":root": "L",
      ':root[data-theme="dark"]': "D",
      "@media (prefers-color-scheme: dark)": { ":root:not([data-theme])": "D" },
    });
  });

  it("light and dark: no media query", () => {
    expect(colorSchemeRules("L", "D", "light")).toEqual({ ":root": "L", ':root[data-theme="dark"]': "D" });
    expect(colorSchemeRules("L", "D", "dark")).toEqual({ ":root": "D", ':root[data-theme="light"]': "L" });
  });

  it("conditions for styles that change with the scheme match the rules", () => {
    expect(colorSchemeConditions("dark", "system")).toEqual([
      { selector: ':root[data-theme="dark"]' },
      { media: "(prefers-color-scheme: dark)", selector: ":root:not([data-theme])" },
    ]);
    expect(colorSchemeConditions("dark", "light")).toEqual([{ selector: ':root[data-theme="dark"]' }]);
    expect(colorSchemeConditions("dark", "dark")).toEqual([{ selector: ':root:not([data-theme="light"])' }]);
  });

  it("emits both schemes as CSS", () => {
    const css = themeToCssText({ ...wardstackConfig.theme, colorMode: "system" });
    expect(css).toContain(":root{color-scheme:light;--ws-bg:#f8fafc");
    expect(css).toContain(':root[data-theme="dark"]{color-scheme:dark;--ws-bg:#0b1120');
    expect(css).toContain("@media (prefers-color-scheme: dark){:root:not([data-theme]){color-scheme:dark;");
    expect(css).toContain("--ws-primary-text:");
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => {
    const full = join(dir, e);
    return statSync(full).isDirectory() ? sourceFiles(full) : [".ts", ".tsx", ".css"].includes(extname(full)) ? [full] : [];
  });
}

describe("the UI kit", () => {
  it("uses only --ws-* variables that the theme defines", () => {
    const defined = new Set(allCssVariableNames());
    const unknown = sourceFiles(join(process.cwd(), "src", "ui")).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/--ws-[a-z0-9-]*[a-z0-9]/g)]
        .map((m) => m[0])
        .filter((name) => !defined.has(name))
        .map((name) => `${file}: ${name}`),
    );
    expect(unknown).toEqual([]);
  });
});
