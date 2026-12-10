/** Small, dependency-free helpers for #rrggbb colors (WCAG contrast, mixing). */

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex(rgb: Rgb): string {
  return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
}

export function isHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #rrggbb colors, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `amount` (0..1) of `b` mixed into `a`. */
export function mix(a: string, b: string, amount: number): string {
  const [x, y] = [toRgb(a), toRgb(b)];
  return toHex(x.map((c, i) => c + (y[i]! - c) * amount) as Rgb);
}

/**
 * `color` itself if it reaches `ratio` against `background`; otherwise the
 * least-changed mix toward white or black (whichever moves away from the
 * background) that does. Used for brand-colored text on light and dark pages.
 */
export function withContrast(color: string, background: string, ratio = 4.5): string {
  if (!isHexColor(color) || !isHexColor(background) || contrast(color, background) >= ratio) return color;
  const target = toHex(luminance(background) < 0.18 ? [255, 255, 255] : [0, 0, 0]);
  for (let step = 1; step <= 20; step++) {
    const candidate = mix(color, target, step / 20);
    if (contrast(candidate, background) >= ratio) return candidate;
  }
  return target;
}
