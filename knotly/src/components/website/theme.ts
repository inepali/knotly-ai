// src/components/website/theme.ts — CSS variables for a wedding website's look.
// Takes a resolved template look (src/lib/site-templates.ts). A legacy theme key is still accepted
// for callers not yet moved to templates (it maps to the same look the seeded template has).
import type { CSSProperties } from "react";
import type { ThemeKey } from "@/lib/wedding-site";
import { legacyDesign, resolveLook, type SiteLook } from "@/lib/site-templates";

export function themeStyle(lookOrKey: SiteLook | ThemeKey): CSSProperties {
  const look = typeof lookOrKey === "string" ? resolveLook(legacyDesign(lookOrKey), null, lookOrKey) : lookOrKey;
  const p = look.palette;
  return {
    ["--ws-bg" as string]: p.bg,
    ["--ws-ink" as string]: p.ink,
    ["--ws-accent" as string]: p.accent,
    ["--ws-soft" as string]: p.soft,
    ["--ws-accent2" as string]: p.accent2 ?? p.accent,
    ["--ws-display" as string]: look.displayFont,
    ["--ws-heading-weight" as string]: String(look.headingWeight),
    background: p.bg,
    color: p.ink,
    fontFamily: look.bodyFont,
  };
}
