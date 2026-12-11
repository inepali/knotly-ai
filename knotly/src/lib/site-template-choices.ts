// src/lib/site-template-choices.ts — the website templates a couple can choose from
// (wedding-site-templates-admin-spec.md, step 7). Everything comes from each template's PUBLISHED
// snapshot, never an admin's unpublished draft. Works with the couple's own (RLS) client: published
// templates and their live snapshots are readable by everyone.
import type { Sb } from "./actions/result";
import { TemplateDesign, TemplateTraditions, legacyDesign, type Palette, type TemplateTraditions as Traditions } from "./site-templates";
import { normalizeSections, THEMES, type Section, type ThemeKey } from "./wedding-site";

export type TemplateChoice = {
  id: string;
  key: string;
  name: string;
  description: string;
  tags: string[];
  previewPath: string | null;
  palettes: Pick<Palette, "key" | "name" | "bg" | "ink" | "accent" | "soft">[];
  defaultPalette: string;
  /** Sections a new site starts with, with the couple's love story filled in. */
  starterSections: Section[];
  traditions: Traditions;
  /** Archived: only shown because this couple's site already uses it. */
  archived: boolean;
};

type Snapshot = { name?: string; description?: string; tags?: string[]; design?: unknown; starter_sections?: unknown; traditions?: unknown; preview_path?: string | null };

function toChoice(id: string, key: string, snap: Snapshot, archived: boolean, loveStory: string | null): TemplateChoice {
  const parsed = TemplateDesign.safeParse(snap.design);
  const design = parsed.success ? parsed.data : legacyDesign((key in THEMES ? key : "classic") as ThemeKey);
  const trad = TemplateTraditions.safeParse(snap.traditions);
  const starter = Array.isArray(snap.starter_sections) && snap.starter_sections.length ? snap.starter_sections : undefined;
  const sections = normalizeSections(starter, loveStory).map((s) =>
    s.type === "story" && !s.text.trim() && loveStory ? { ...s, text: loveStory, enabled: true } : s
  );
  return {
    id,
    key,
    name: snap.name ?? key,
    description: snap.description ?? "",
    tags: Array.isArray(snap.tags) ? snap.tags : [],
    previewPath: snap.preview_path ?? null,
    palettes: design.palettes.map(({ key: k, name, bg, ink, accent, soft }) => ({ key: k, name, bg, ink, accent, soft })),
    defaultPalette: design.defaultPalette,
    starterSections: sections,
    traditions: trad.success ? trad.data : { mode: "none", packs: [] },
    archived,
  };
}

/** Published templates in display order, plus the site's current template if it's been archived. */
export async function loadTemplateChoices(sb: Sb, currentId: string | null, loveStory: string | null): Promise<TemplateChoice[]> {
  const { data: rows } = await sb
    .from("site_templates")
    .select("id, key, published_version, sort, name")
    .eq("status", "published")
    .order("sort")
    .order("name");
  const list = (rows ?? []) as { id: string; key: string; published_version: number }[];
  const ids = [...new Set([...list.map((r) => r.id), ...(currentId ? [currentId] : [])])];
  if (!ids.length) return [];
  const { data: versions } = await sb.from("site_template_versions").select("template_id, version, snapshot").in("template_id", ids);
  const vs = (versions ?? []) as { template_id: string; version: number; snapshot: Snapshot }[];

  const out: TemplateChoice[] = [];
  for (const r of list) {
    const v = vs.find((x) => x.template_id === r.id && x.version === r.published_version);
    if (v) out.push(toChoice(r.id, r.key, v.snapshot, false, loveStory));
  }
  if (currentId && !out.some((c) => c.id === currentId)) {
    // An archived template: RLS shows only its live snapshot (the newest version we can read).
    const v = vs.filter((x) => x.template_id === currentId).sort((a, b) => b.version - a.version)[0];
    if (v) out.push(toChoice(currentId, String(v.snapshot.name ?? "Your current design"), v.snapshot, true, loveStory));
  }
  return out;
}
