import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { THEMES, type ThemeKey } from "./wedding-site";
import { FONTS, TemplateDesign, TemplateTraditions, contrastRatio, legacyDesign, onAccent, paletteContrast, resolveLook } from "./site-templates";
import { headingStyle, themeStyle } from "@/components/website/theme";

const KEYS = Object.keys(THEMES) as ThemeKey[];

const design = (over: Partial<Record<string, unknown>> = {}) => ({
  ...legacyDesign("classic"),
  palettes: [
    { key: "warm", name: "Warm", bg: "#fff8ee", ink: "#2b1d12", accent: "#9b2c1f", soft: "#f6e6cf" },
    { key: "cool", name: "Cool", bg: "#f4f7f6", ink: "#14211d", accent: "#2f6b5a", soft: "#dfe9e5" },
  ],
  defaultPalette: "warm",
  ...over,
});

describe("legacy themes", () => {
  it("every legacy theme is a valid design", () => {
    for (const k of KEYS) expect(TemplateDesign.safeParse(legacyDesign(k)).success).toBe(true);
  });

  it("renders the same CSS as before templates", () => {
    for (const k of KEYS) {
      const t = THEMES[k];
      const s = themeStyle(k) as unknown as Record<string, string>;
      expect(s["--ws-bg"]).toBe(t.bg);
      expect(s["--ws-ink"]).toBe(t.ink);
      expect(s["--ws-accent"]).toBe(t.accent);
      expect(s["--ws-soft"]).toBe(t.soft);
      expect(s.background).toBe(t.bg);
      expect(s.color).toBe(t.ink);
      expect(s.fontFamily).toBe(t.font === "serif" ? 'ui-serif, Georgia, Cambria, "Times New Roman", serif' : "ui-sans-serif, system-ui, sans-serif");
    }
  });

  it("keeps the original corners, plain background and headings", () => {
    for (const k of KEYS) {
      const s = themeStyle(k) as unknown as Record<string, string>;
      expect(s["--ws-radius"]).toBe("1rem"); // Tailwind rounded-2xl
      expect(s["--ws-radius-sm"]).toBe("0.75rem"); // rounded-xl
      expect(s.backgroundImage).toBeUndefined();
      const look = resolveLook(legacyDesign(k), null, k);
      expect(headingStyle(look)).toEqual({ fontFamily: "var(--ws-display)", fontWeight: 400 });
      expect(look.layout).toEqual({ hero: "photo_full", sections: "plain", divider: "none", radius: "soft", photoFrame: "none" });
    }
  });

  it("the migration seeds the same colors as THEMES", () => {
    const sql = readFileSync(fileURLToPath(new URL("../../supabase/migrations/20261210170000_site_templates.sql", import.meta.url)), "utf8");
    for (const k of KEYS) {
      const t = THEMES[k];
      const font = t.font === "serif" ? "system_serif" : "system_sans";
      expect(sql).toContain(`'${k}',`);
      const cols = [`'${k}'`, `'${t.name}'`, "\\d+", `'${font}'`, `'${t.bg}'`, `'${t.ink}'`, `'${t.accent}'`, `'${t.soft}'`];
      expect(sql).toMatch(new RegExp(`\\(${cols.join(",\\s+")}\\)`));
    }
  });
});

describe("TemplateDesign", () => {
  it("accepts a full design", () => {
    expect(TemplateDesign.safeParse(design()).success).toBe(true);
  });

  it("rejects unknown fonts, layouts and patterns", () => {
    const d = design();
    expect(TemplateDesign.safeParse({ ...d, fonts: { ...d.fonts, display: "comic_sans" } }).success).toBe(false);
    expect(TemplateDesign.safeParse({ ...d, layout: { ...d.layout, hero: "carousel" } }).success).toBe(false);
    expect(TemplateDesign.safeParse({ ...d, layout: { ...d.layout, hero: "photo_overlay" } }).success).toBe(true);
    expect(TemplateDesign.safeParse({ ...d, pattern: { kind: "builtin", key: "zebra", opacity: 0.05 } }).success).toBe(false);
  });

  it("rejects colors that aren't 6-digit hex (no CSS can sneak in)", () => {
    for (const bad of ["red", "#fff", "#12345g", "#123456; background:url(x)", "var(--x)"]) {
      const d = design();
      d.palettes[0] = { ...d.palettes[0], bg: bad };
      expect(TemplateDesign.safeParse(d).success).toBe(false);
    }
  });

  it("limits opacity, palette count, duplicate keys and the default palette", () => {
    expect(TemplateDesign.safeParse(design({ pattern: { kind: "builtin", key: "paisley", opacity: 0.5 } })).success).toBe(false);
    const p = design().palettes[0];
    expect(TemplateDesign.safeParse(design({ palettes: [1, 2, 3, 4, 5].map((i) => ({ ...p, key: `p${i}` })) })).success).toBe(false);
    expect(TemplateDesign.safeParse(design({ palettes: [p, p] })).success).toBe(false);
    expect(TemplateDesign.safeParse(design({ defaultPalette: "missing" })).success).toBe(false);
  });

  it("only accepts uploaded images from the template's own folder", () => {
    const ok = "site-templates/3f2b1c4d-0000-4000-8000-000000000000/texture.webp";
    expect(TemplateDesign.safeParse(design({ pattern: { kind: "image", path: ok, opacity: 0.05 } })).success).toBe(true);
    for (const bad of ["https://evil.example/x.png", "../secret", "site-templates/x/../../y.png"]) {
      expect(TemplateDesign.safeParse(design({ pattern: { kind: "image", path: bad, opacity: 0.05 } })).success).toBe(false);
    }
  });
});

describe("fonts", () => {
  it("every non-system font points at a variable declared in site-fonts.ts", () => {
    const src = readFileSync(fileURLToPath(new URL("./site-fonts.ts", import.meta.url)), "utf8");
    for (const [key, f] of Object.entries(FONTS)) {
      if (key.startsWith("system_")) continue;
      const v = f.stack.match(/^var\((--wsf-[a-z-]+)\)/)?.[1];
      expect(v, key).toBeTruthy();
      expect(src, key).toContain(`variable: "${v}"`);
    }
  });
});

describe("theme styles", () => {
  it("adds a pattern only when the template has one", () => {
    const look = resolveLook(design({ pattern: { kind: "builtin", key: "lattice", opacity: 0.05 } }), null);
    expect((themeStyle(look) as Record<string, unknown>).backgroundImage).toMatch(/^url\("data:image\/svg\+xml/);
  });

  it("sets rounder or square corners", () => {
    const round = themeStyle(resolveLook(design({ layout: { ...legacyDesign("classic").layout, radius: "round" } }), null)) as Record<string, unknown>;
    const none = themeStyle(resolveLook(design({ layout: { ...legacyDesign("classic").layout, radius: "none" } }), null)) as Record<string, unknown>;
    expect(round["--ws-radius"]).toBe("1.75rem");
    expect(none["--ws-radius"]).toBe("0");
  });

  it("styles headings from the template", () => {
    const look = resolveLook(design({ fonts: { display: "cinzel", body: "lora", headingWeight: 600, headingCase: "upper" } }), null);
    expect(headingStyle(look)).toMatchObject({ fontWeight: 600, textTransform: "uppercase" });
  });
});

describe("resolveLook", () => {
  it("uses the chosen palette, else the default", () => {
    expect(resolveLook(design(), "cool").palette.key).toBe("cool");
    expect(resolveLook(design(), "nope").palette.key).toBe("warm");
    expect(resolveLook(design(), null).palette.key).toBe("warm");
  });

  it("maps font keys to stacks", () => {
    const d = design({ fonts: { display: "marcellus", body: "lora", headingWeight: 600, headingCase: "upper" } });
    const look = resolveLook(d, null);
    expect(look.displayFont).toBe(FONTS.marcellus.stack);
    expect(look.bodyFont).toBe(FONTS.lora.stack);
    expect(look.headingWeight).toBe(600);
  });

  it("falls back to the legacy theme when the stored design is broken or missing", () => {
    for (const bad of [null, undefined, {}, { palettes: [] }, "x"]) {
      expect(resolveLook(bad, null, "midnight").palette.bg).toBe(THEMES.midnight.bg);
    }
  });
});

describe("contrast", () => {
  it("matches known WCAG ratios", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    expect(contrastRatio("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
  });

  it("flags a palette that fails", () => {
    const checks = paletteContrast({ key: "x", name: "X", bg: "#ffffff", ink: "#999999", accent: "#eeeeee", soft: "#fafafa" });
    expect(checks.find((c) => c.pair === "Text on background")?.ok).toBe(false);
    expect(checks.find((c) => c.pair === "Accent on background")?.ok).toBe(false);
  });

  it("passes the legacy Classic palette", () => {
    expect(paletteContrast(legacyDesign("classic").palettes[0]).every((c) => c.ok)).toBe(true);
  });
});

describe("TemplateTraditions", () => {
  it("needs packs when the couple picks one or they're added for them", () => {
    expect(TemplateTraditions.safeParse({ mode: "pick_one", packs: [] }).success).toBe(false);
    expect(TemplateTraditions.safeParse({ mode: "preselected", packs: [] }).success).toBe(false);
    expect(TemplateTraditions.safeParse({ mode: "pick_one", packs: ["hindu", "sikh"] }).success).toBe(true);
    expect(TemplateTraditions.safeParse({ mode: "any", packs: [] }).success).toBe(true);
    expect(TemplateTraditions.safeParse({ mode: "none", packs: [] }).success).toBe(true);
  });
});

describe("button text on the accent", () => {
  it("is white on dark accents and near-black on light ones", () => {
    expect(onAccent("#8a6a3b")).toBe("#ffffff"); // Classic: unchanged
    expect(onAccent("#111111")).toBe("#ffffff");
    expect(onAccent("#d6b36a")).toBe("#111111"); // Midnight gold: was white text, hard to read
    expect(onAccent("#f3c969")).toBe("#111111");
  });
  it("is set as a CSS variable", () => {
    expect((themeStyle("midnight") as Record<string, unknown>)["--ws-on-accent"]).toBe("#111111");
    expect((themeStyle("classic") as Record<string, unknown>)["--ws-on-accent"]).toBe("#ffffff");
  });
});
