/** Validation and color helpers for values the user types into the CLI. */

export const DEFAULT_COLOR = "#0f766e";

export function validateProjectName(name: string): string | undefined {
  if (!name) return "Enter a name.";
  if (name.length > 214) return "Use at most 214 characters.";
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(name)) return "Use lowercase letters, digits, '.', '_' or '-', starting with a letter or digit.";
  return undefined;
}

export function toProjectName(input: string): string {
  return (
    input
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[^a-z0-9]+/, "")
      .replace(/-+$/, "") || "wardstack-app"
  );
}

/** Brand names go into TypeScript strings and Markdown, so we allow a safe character set only. */
export function validateBrandName(name: string): string | undefined {
  const v = name.trim();
  if (!v) return "Enter a brand name.";
  if (v.length > 60) return "Use at most 60 characters.";
  if (!/^[\p{L}\p{N} &'.,()-]+$/u.test(v)) return "Use letters, digits, spaces and & ' . , ( ) - only.";
  return undefined;
}

export function validateHexColor(value: string): string | undefined {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? undefined : "Use a 6-digit hex color like #0f766e.";
}

export function titleCase(slug: string): string {
  return slug
    .split(/[-_.\s]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}

export function logoText(brand: string): string {
  const words = brand.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
  const text = words.length >= 2 ? words[0]![0]! + words[1]![0]! : (words[0] ?? "WS").slice(0, 2);
  return text.toUpperCase();
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** White or near-black, whichever reads better on the brand color. */
export function readableForeground(hex: string): string {
  return contrast(hex, "#ffffff") >= contrast(hex, "#0f172a") ? "#ffffff" : "#0f172a";
}

/** A dark sidebar tinted with the brand color. */
export function sidebarBackground(hex: string): string {
  const [r, g, b] = rgb(hex);
  const mix = 0.78; // share of near-black
  const base: [number, number, number] = [2, 6, 23];
  return toHex([r * (1 - mix) + base[0] * mix, g * (1 - mix) + base[1] * mix, b * (1 - mix) + base[2] * mix]);
}

export function brandTheme(primaryInput: string) {
  const primary = primaryInput.trim().toLowerCase();
  return {
    primary,
    primaryForeground: readableForeground(primary),
    sidebarBg: sidebarBackground(primary),
    sidebarForeground: "#f8fafc",
  };
}
