import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { neutralPalette, themeToCssText, themeToCssVariables, type NeutralPalette } from "./theme";

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #rrggbb colors. */
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Text and background pairs the kits draw, each needing 4.5:1 (WCAG AA,
 * normal text). Disabled inputs (textMuted on disabledBg) are exempt in WCAG,
 * and textFaint is only used for placeholders.
 */
function textPairs(p: NeutralPalette): [string, string, string][] {
  const pairs: [string, string, string][] = [];
  for (const bg of ["bg", "surface", "surfaceMuted"] as const) {
    for (const fg of ["text", "textBody", "textMuted", "danger"] as const) pairs.push([`${fg} on ${bg}`, p[fg], p[bg]]);
  }
  pairs.push(["textBody on surfaceHover (ghost button)", p.textBody, p.surfaceHover]);
  pairs.push(["dangerForeground on danger", p.dangerForeground, p.danger]);
  pairs.push(["dangerForeground on dangerHover", p.dangerForeground, p.dangerHover]);
  for (const [tone, c] of Object.entries(p.tones)) pairs.push([`${tone} tone text`, c.text, c.bg]);
  return pairs;
}

describe("neutral palette", () => {
  for (const [mode, palette] of Object.entries(neutralPalette)) {
    it(`${mode}: every text color reaches 4.5:1 on its background`, () => {
      const failing = textPairs(palette)
        .map(([name, fg, bg]) => [name, contrast(fg, bg)] as const)
        .filter(([, ratio]) => ratio < 4.5)
        .map(([name, ratio]) => `${name}: ${ratio.toFixed(2)}`);
      expect(failing).toEqual([]);
    });
  }

  it("emits every palette color as a --ws-* variable", () => {
    const vars = themeToCssVariables();
    for (const name of ["--ws-bg", "--ws-surface", "--ws-text-muted", "--ws-danger-foreground", "--ws-success-bg", "--ws-danger-border"])
      expect(vars[name], name).toBeTruthy();
    expect(themeToCssText()).toMatch(/^:root\{color-scheme:light;/);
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
    const defined = new Set(Object.keys(themeToCssVariables()));
    const unknown = sourceFiles(join(process.cwd(), "src", "ui")).flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/--ws-[a-z0-9-]*[a-z0-9]/g)]
        .map((m) => m[0])
        .filter((name) => !defined.has(name))
        .map((name) => `${file}: ${name}`),
    );
    expect(unknown).toEqual([]);
  });
});
