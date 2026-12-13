// src/lib/flyer/colors.ts — the referral flyer's colors (vendor-referral-flyer-spec.md §3). The
// vendor picks one primary color; everything else is derived here so text stays readable on paper.
// Client-safe: the dialog's preview and the PDF route use the same rules.

export const FLYER_INK = "#2A2024";
export const FLYER_INK_MUTED = "#6B5E63";
export const FLYER_IVORY = "#FBF8F4";
export const FLYER_QR_DARK = "#1F1A17";
export const FLYER_DEFAULT_COLOR = "#007595";

/** The preset swatches in the dialog: Knotly teal first. */
export const FLYER_PRESETS: readonly { name: string; hex: string }[] = [
  { name: "Knotly teal", hex: "#007595" },
  { name: "Plum", hex: "#6B2D5C" },
  { name: "Rose", hex: "#A63D57" },
  { name: "Sage", hex: "#3F6B4F" },
  { name: "Navy", hex: "#1F3A5F" },
  { name: "Charcoal", hex: "#2A2024" },
];

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb | null {
  if (!HEX_COLOR.test(hex)) return null;
  return [0, 2, 4].map((i) => parseInt(hex.slice(1 + i, 3 + i), 16)) as Rgb;
}

export function toHex([r, g, b]: Rgb) {
  return "#" + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function luminance([r, g, b]: Rgb) {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio between two colors, 1–21. */
export function contrast(a: Rgb, b: Rgb) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** a mixed toward b by t (0 = a, 1 = b). */
export function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t) as Rgb;
}

function toHsl([r, g, b]: Rgb): [number, number, number] {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h / 6, s, l];
}

function fromHsl([h, s, l]: [number, number, number]): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
}

/** The color, darkened in 5% lightness steps until it reads at 4.5:1 on `ground`. */
export function readableOn(color: Rgb, ground: Rgb): Rgb {
  let c = color;
  const [h, s, l0] = toHsl(color);
  for (let l = l0; contrast(c, ground) < 4.5 && l > 0; ) {
    l = Math.max(0, l - 0.05);
    c = fromHsl([h, s, l]);
  }
  return c;
}

export type FlyerPalette = {
  /** The vendor's color: the bottom panel's fill. */
  panel: string;
  /** Text on the panel: white or ink, whichever reads better on it. */
  panelText: string;
  /** The link box on the panel: a darker (white text) or lighter (ink text) shade of it. */
  linkBox: string;
  /** Wordmark, eyebrow and icons on the ivory page: the vendor's color, darkened if needed. */
  accent: string;
};

/** All flyer colors from the vendor's choice. An invalid hex falls back to Knotly teal. */
export function flyerPalette(hex: string): FlyerPalette {
  const color = parseHex(hex) ?? parseHex(FLYER_DEFAULT_COLOR)!;
  const white: Rgb = [255, 255, 255];
  const ink = parseHex(FLYER_INK)!;
  // Whichever of white and ink reads better on the panel; the link box is a shade of the panel
  // that keeps that text readable (darker under white text, lighter under ink).
  const useWhite = contrast(white, color) >= contrast(ink, color);
  return {
    panel: toHex(color),
    panelText: toHex(useWhite ? white : ink),
    linkBox: toHex(useWhite ? mix(color, [0, 0, 0], 0.2) : mix(color, white, 0.35)),
    accent: toHex(readableOn(color, parseHex(FLYER_IVORY)!)),
  };
}
