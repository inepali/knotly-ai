// The launch templates and packs are seeded by SQL (20261211060000_launch_templates.sql). This
// checks that seed against the same rules the admin designer and publish checks use.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { SectionInput } from "./actions/website";
import { VENDOR_CATEGORIES } from "./categories";
import { TemplateDesign, TemplateTraditions, paletteContrast } from "./site-templates";

// The section schema lives next to server-only storage code; tests use the in-memory stand-in.
vi.mock("@/lib/storage", () => import("@/lib/storage/fake"));

const sql = readFileSync(fileURLToPath(new URL("../../supabase/migrations/20261211060000_launch_templates.sql", import.meta.url)), "utf8");
const jsonBlocks = [...sql.matchAll(/\$j\$([\s\S]*?)\$j\$/g)].map((m) => JSON.parse(m[1]));
const designs = jsonBlocks.filter((b) => !Array.isArray(b));
const starters = jsonBlocks.filter((b) => Array.isArray(b));
const traditions = [...sql.matchAll(/'(\{"mode"[^']+\})'/g)].map((m) => JSON.parse(m[1]));

// Fails loudly if the seed's shape changes and the patterns above stop finding things.
if (designs.length !== 3 || starters.length !== 3 || traditions.length !== 3) throw new Error("launch seed not parsed");

describe("launch templates seed", () => {
  it("has three valid designs whose color sets all pass the publish contrast check", () => {
    for (const d of designs) {
      const r = TemplateDesign.safeParse(d);
      expect(r.success, JSON.stringify(r.error?.issues)).toBe(true);
      for (const p of r.data!.palettes) for (const c of paletteContrast(p)) expect(c.ok, `${p.name}: ${c.pair} ${c.ratio}`).toBe(true);
    }
  });

  it("has valid starter sections and traditions", () => {
    for (const s of starters) expect(z.array(SectionInput).max(20).safeParse(s).success).toBe(true);
    for (const t of traditions) expect(TemplateTraditions.safeParse(t).success).toBe(true);
    expect(traditions.map((t) => t.mode)).toEqual(["pick_one", "preselected", "any"]);
  });

  it("offers only the packs it seeds", () => {
    const packs = [...sql.matchAll(/^\s+\('(\w+)', '[^']+', \$q\$/gm)].map((m) => m[1]);
    expect(packs).toEqual(["hindu", "sikh", "gujarati", "chinese", "western"]);
    for (const t of traditions) for (const k of t.packs) expect(packs).toContain(k);
  });

  it("only suggests vendor categories Knotly has", () => {
    const slugs = new Set<string>(VENDOR_CATEGORIES.map((c) => c.slug));
    const used = [...sql.matchAll(/'\{([a-z_,]*)\}', \d+\)/g)].flatMap((m) => m[1].split(",").filter(Boolean));
    expect(used.length).toBeGreaterThan(20);
    for (const c of used) expect(slugs.has(c), c).toBe(true);
  });
});
