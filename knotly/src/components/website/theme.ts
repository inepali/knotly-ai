// src/components/website/theme.ts — CSS variables for a wedding website's look.
// Takes a resolved template look (src/lib/site-templates.ts). A legacy theme key is still accepted
// for callers not yet moved to templates (it maps to the same look the seeded template has).
// Defaults (radius "soft", no pattern, heading weight 400) reproduce the original five themes.
import type { CSSProperties } from "react";
import type { ThemeKey } from "@/lib/wedding-site";
import { legacyDesign, onAccent, resolveLook, type SiteLook } from "@/lib/site-templates";
import { patternImage } from "@/lib/site-patterns";
import { mediaUrl } from "@/lib/storage/areas";

const RADIUS = { none: ["0", "0"], soft: ["1rem", "0.75rem"], round: ["1.75rem", "1.25rem"] } as const;

export function toLook(lookOrKey: SiteLook | ThemeKey): SiteLook {
  return typeof lookOrKey === "string" ? resolveLook(legacyDesign(lookOrKey), null, lookOrKey) : lookOrKey;
}

/** A template image (texture, motif) by its storage path. */
export function templateAssetUrl(path: string) {
  return mediaUrl("sites", path);
}

/** The background-image for the look's pattern or texture, or null. */
export function lookPattern(look: SiteLook): string | null {
  const p = look.pattern;
  if (p.kind === "builtin") return patternImage(p.key, look.palette.accent, p.opacity);
  if (p.kind === "image") return `url("${templateAssetUrl(p.path)}")`;
  return null;
}

export function themeStyle(lookOrKey: SiteLook | ThemeKey): CSSProperties {
  const look = toLook(lookOrKey);
  const p = look.palette;
  const [radius, radiusSm] = RADIUS[look.layout.radius];
  const bgImage = lookPattern(look);
  const style: CSSProperties = {
    ["--ws-bg" as string]: p.bg,
    ["--ws-ink" as string]: p.ink,
    ["--ws-accent" as string]: p.accent,
    ["--ws-soft" as string]: p.soft,
    ["--ws-accent2" as string]: p.accent2 ?? p.accent,
    // Button text on the accent color: white or near-black, whichever is easier to read.
    ["--ws-on-accent" as string]: onAccent(p.accent),
    ["--ws-display" as string]: look.displayFont,
    ["--ws-heading-weight" as string]: String(look.headingWeight),
    ["--ws-radius" as string]: radius,
    ["--ws-radius-sm" as string]: radiusSm,
    background: p.bg,
    color: p.ink,
    fontFamily: look.bodyFont,
  };
  if (bgImage) {
    style.backgroundImage = bgImage;
    // An uploaded texture is shown faintly over the background color.
    if (look.pattern.kind === "image") {
      style.backgroundImage = `linear-gradient(color-mix(in srgb, ${p.bg} ${Math.round((1 - look.pattern.opacity) * 100)}%, transparent), color-mix(in srgb, ${p.bg} ${Math.round((1 - look.pattern.opacity) * 100)}%, transparent)), ${bgImage}`;
      style.backgroundSize = "auto, 480px";
    }
  }
  return style;
}

/** Inline style for h1/h2 headings: display font, weight and letter case. */
export function headingStyle(look: SiteLook): CSSProperties {
  return {
    fontFamily: "var(--ws-display)",
    fontWeight: look.headingWeight,
    ...(look.headingCase === "upper" ? { textTransform: "uppercase", letterSpacing: "0.08em" } : {}),
    ...(look.headingCase === "small-caps" ? { fontVariant: "small-caps", letterSpacing: "0.04em" } : {}),
  };
}
