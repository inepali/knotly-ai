// src/lib/site-templates.ts — wedding website templates: design tokens, option sets and the
// resolved "look" a site renders with (wedding-site-templates-admin-spec.md). No database here.
//
// Admins pick from the option sets below; nothing an admin types reaches the page as CSS or HTML.
import { z } from "zod";
import { THEMES, type ThemeKey } from "./wedding-site";

// ---------- option sets (code-owned) ----------

/** Fonts admins can choose. `system_*` keep the original five themes identical; the rest come
 *  from src/lib/site-fonts.ts (next/font, --wsf-* variables, downloaded only when used). */
export const FONTS = {
  system_serif: { name: "Classic serif (system)", stack: 'ui-serif, Georgia, Cambria, "Times New Roman", serif' },
  system_sans: { name: "Clean sans (system)", stack: "ui-sans-serif, system-ui, sans-serif" },
  cormorant: { name: "Cormorant Garamond", stack: "var(--wsf-cormorant), ui-serif, Georgia, serif" },
  playfair: { name: "Playfair Display", stack: "var(--wsf-playfair), ui-serif, Georgia, serif" },
  marcellus: { name: "Marcellus", stack: "var(--wsf-marcellus), ui-serif, Georgia, serif" },
  cinzel: { name: "Cinzel", stack: "var(--wsf-cinzel), ui-serif, Georgia, serif" },
  jakarta: { name: "Plus Jakarta Sans", stack: "var(--wsf-jakarta), ui-sans-serif, system-ui, sans-serif" },
  montserrat: { name: "Montserrat", stack: "var(--wsf-montserrat), ui-sans-serif, system-ui, sans-serif" },
  inter: { name: "Inter", stack: "var(--wsf-inter), ui-sans-serif, system-ui, sans-serif" },
  lora: { name: "Lora", stack: "var(--wsf-lora), ui-serif, Georgia, serif" },
  source_serif: { name: "Source Serif 4", stack: "var(--wsf-source-serif), ui-serif, Georgia, serif" },
  dm_sans: { name: "DM Sans", stack: "var(--wsf-dm-sans), ui-sans-serif, system-ui, sans-serif" },
  great_vibes: { name: "Great Vibes", stack: "var(--wsf-great-vibes), cursive" },
} as const;
export type FontKey = keyof typeof FONTS;

/** photo_full: big photo, names under it (the original layout). photo_overlay: names over the
 *  photo. photo_split: photo beside the names. framed: photo in an ornamental frame. text_only. */
export const HERO_STYLES = ["photo_full", "photo_overlay", "photo_split", "framed", "text_only"] as const;
export const SECTION_STYLES = ["plain", "cards", "bordered"] as const;
export const DIVIDERS = ["none", "line", "motif", "pattern_band"] as const;
export const RADII = ["none", "soft", "round"] as const;
export const PHOTO_FRAMES = ["none", "arch", "circle", "border"] as const;
export const PATTERNS = [
  "paisley", "mandala_dots", "lattice", "cloud_scroll", "fine_grid", "botanical_line", "knot_line",
] as const;
export const TRADITION_MODES = ["pick_one", "preselected", "any", "none"] as const;

// ---------- design tokens ----------

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color like #8a6a3b.");
const slugKey = z.string().regex(/^[a-z0-9](?:[a-z0-9_]{0,38}[a-z0-9])?$/, "Use lowercase letters, numbers and underscores.");
const storagePath = z.string().max(200).regex(/^site-templates\/[0-9a-f-]{36}\/[\w.-]+$/, "Upload the image first.");

export const Palette = z.object({
  key: slugKey,
  name: z.string().trim().min(1).max(40),
  bg: hex,
  ink: hex,
  accent: hex,
  soft: hex,
  accent2: hex.optional(),
});
export type Palette = z.infer<typeof Palette>;

export const TemplateDesign = z
  .object({
    palettes: z.array(Palette).min(1).max(4),
    defaultPalette: slugKey,
    fonts: z.object({
      display: z.enum(Object.keys(FONTS) as [FontKey, ...FontKey[]]),
      body: z.enum(Object.keys(FONTS) as [FontKey, ...FontKey[]]),
      headingWeight: z.union([z.literal(400), z.literal(500), z.literal(600), z.literal(700)]),
      headingCase: z.enum(["normal", "upper", "small-caps"]),
    }),
    layout: z.object({
      hero: z.enum(HERO_STYLES),
      sections: z.enum(SECTION_STYLES),
      divider: z.enum(DIVIDERS),
      radius: z.enum(RADII),
      photoFrame: z.enum(PHOTO_FRAMES),
    }),
    pattern: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("none"), opacity: z.number().min(0.03).max(0.15) }),
      z.object({ kind: z.literal("builtin"), key: z.enum(PATTERNS), opacity: z.number().min(0.03).max(0.15) }),
      z.object({ kind: z.literal("image"), path: storagePath, opacity: z.number().min(0.03).max(0.15) }),
    ]),
    motif: z.object({ path: storagePath.optional() }),
  })
  .superRefine((d, ctx) => {
    const keys = d.palettes.map((p) => p.key);
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", path: ["palettes"], message: "Palette keys must be unique." });
    if (!keys.includes(d.defaultPalette)) ctx.addIssue({ code: "custom", path: ["defaultPalette"], message: "Pick one of the palettes as the default." });
  });
export type TemplateDesign = z.infer<typeof TemplateDesign>;

/** Which tradition packs a template offers couples:
 *  pick_one: the couple picks exactly one of `packs` (e.g. Gathbandhan: Hindu, Sikh or Gujarati).
 *  preselected: `packs` are applied for them (they can remove them).
 *  any: the couple picks any number; an empty `packs` means every live pack.
 *  none: the template offers no packs. */
export const TemplateTraditions = z
  .object({
    mode: z.enum(TRADITION_MODES),
    packs: z.array(slugKey).max(10),
  })
  .superRefine((t, ctx) => {
    if ((t.mode === "pick_one" || t.mode === "preselected") && t.packs.length === 0)
      ctx.addIssue({ code: "custom", path: ["packs"], message: "Choose the packs this template offers." });
  });
export type TemplateTraditions = z.infer<typeof TemplateTraditions>;

// ---------- the original five themes as designs ----------

/** The design a legacy theme key maps to (same as the seed in 20261210170000_site_templates.sql). */
export function legacyDesign(key: ThemeKey): TemplateDesign {
  const t = THEMES[key] ?? THEMES.classic;
  const font: FontKey = t.font === "serif" ? "system_serif" : "system_sans";
  return {
    palettes: [{ key: "default", name: t.name, bg: t.bg, ink: t.ink, accent: t.accent, soft: t.soft }],
    defaultPalette: "default",
    fonts: { display: font, body: font, headingWeight: 400, headingCase: "normal" },
    layout: { hero: "photo_full", sections: "plain", divider: "none", radius: "soft", photoFrame: "none" },
    pattern: { kind: "none", opacity: 0.06 },
    motif: {},
  };
}

// ---------- the resolved look ----------

/** What a page needs to render a template: one palette, font stacks and layout choices. */
export type SiteLook = {
  palette: Palette;
  displayFont: string;
  bodyFont: string;
  headingWeight: number;
  headingCase: "normal" | "upper" | "small-caps";
  layout: TemplateDesign["layout"];
  pattern: TemplateDesign["pattern"];
  motifPath: string | null;
};

/** Turn stored design JSON into a look. Bad or missing JSON falls back to the legacy theme, so a
 *  broken template can never take a couple's page down. */
export function resolveLook(design: unknown, paletteKey: string | null | undefined, fallback: ThemeKey = "classic"): SiteLook {
  const parsed = TemplateDesign.safeParse(design);
  const d = parsed.success ? parsed.data : legacyDesign(fallback);
  const palette = d.palettes.find((p) => p.key === paletteKey) ?? d.palettes.find((p) => p.key === d.defaultPalette) ?? d.palettes[0];
  return {
    palette,
    displayFont: FONTS[d.fonts.display].stack,
    bodyFont: FONTS[d.fonts.body].stack,
    headingWeight: d.fonts.headingWeight,
    headingCase: d.fonts.headingCase,
    layout: d.layout,
    pattern: d.pattern,
    motifPath: d.motif.path ?? null,
  };
}

// ---------- contrast (WCAG 2.x) ----------

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}
function luminance(color: string): number {
  const n = parseInt(color.slice(1), 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}
/** Contrast ratio between two #rrggbb colors, 1–21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Text color for buttons filled with the accent: white or near-black, whichever reads better. */
export function onAccent(accent: string): "#ffffff" | "#111111" {
  return contrastRatio(accent, "#ffffff") >= contrastRatio(accent, "#111111") ? "#ffffff" : "#111111";
}

export type ContrastCheck = { pair: string; ratio: number; min: number; ok: boolean };
/** The publish checks for one palette: body text, accent, and text on accent-colored buttons. */
export function paletteContrast(p: Palette): ContrastCheck[] {
  const buttonText = contrastRatio(p.accent, onAccent(p.accent));
  const rows: [string, number, number][] = [
    ["Text on background", contrastRatio(p.ink, p.bg), 4.5],
    ["Accent on background", contrastRatio(p.accent, p.bg), 3],
    ["Button text on accent", buttonText, 4.5],
  ];
  return rows.map(([pair, ratio, min]) => ({ pair, ratio: Math.round(ratio * 100) / 100, min, ok: ratio >= min }));
}
