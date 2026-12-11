// src/lib/site-template-admin.ts — Admin → Templates (wedding-site-templates-admin-spec.md, step 3):
// list, create (blank or duplicate), save the draft, and sign uploads for template images.
// Called from admin server actions with the service-role client after an admin check; every
// change is written to admin_audit_log. Publishing (what couples see) is a separate step: saving a
// draft never changes a live site.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./actions/result";
import { SectionInput } from "./actions/website";
import { defaultSections } from "./wedding-site";
import { TemplateDesign, TemplateTraditions, legacyDesign, paletteContrast, type TemplateDesign as Design } from "./site-templates";
import { removeObjects, uploadProblem, uploadTicket, verifyUpload } from "@/lib/storage";

export const TEMPLATE_KEY = /^[a-z0-9](?:[a-z0-9_]{1,38}[a-z0-9])$/;

/** "Red Thread" → "red_thread". */
export const suggestTemplateKey = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // drop accents: "ā" → "a"
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/, "");

/** A new template's starting design: neutral colors, the original layout. */
export function blankDesign(): Design {
  const d = legacyDesign("classic");
  return {
    ...d,
    palettes: [{ key: "default", name: "Default", bg: "#ffffff", ink: "#1f2937", accent: "#8a5a2b", soft: "#f4efe8" }],
  };
}

const uuid = z.uuid();
const storagePath = z.string().max(200).regex(/^site-templates\/[0-9a-f-]{36}\/[\w.-]+$/);
const tag = z.string().trim().min(1).max(24);

export const CreateTemplateInput = z.object({
  name: z.string().trim().min(1, "Give the template a name.").max(40),
  key: z.string().trim().regex(TEMPLATE_KEY, "Key: 3–40 lowercase letters, numbers or underscores."),
  /** "blank", or the id of a template to copy. */
  from: z.union([z.literal("blank"), uuid]),
});

export const SaveTemplateInput = z.object({
  id: uuid,
  name: z.string().trim().min(1, "Give the template a name.").max(40),
  /** Only used while the template has never been published; the key is locked after that. */
  key: z.string().trim().regex(TEMPLATE_KEY, "Key: 3–40 lowercase letters, numbers or underscores."),
  description: z.string().trim().max(200),
  tags: z.array(tag).max(8),
  sort: z.number().int().min(0).max(10000),
  previewPath: storagePath.nullable(),
  design: TemplateDesign,
  starterSections: z.array(SectionInput).max(20),
  /** Which tradition packs the template offers (Traditions tab). */
  traditions: TemplateTraditions.optional(),
});
export type SaveTemplateInput = z.input<typeof SaveTemplateInput>;

export const TemplateUploadInput = z.object({
  templateId: uuid,
  contentType: z.enum(["image/webp", "image/jpeg"]),
  bytes: z.number().int().positive(),
});

export type TemplateRow = {
  id: string;
  key: string;
  name: string;
  description: string;
  tags: string[];
  status: "draft" | "published" | "archived";
  design: unknown;
  starter_sections: unknown;
  traditions: unknown;
  preview_path: string | null;
  sort: number;
  version: number;
  published_version: number | null;
  updated_at: string;
};

const COLS = "id, key, name, description, tags, status, design, starter_sections, traditions, preview_path, sort, version, published_version, updated_at";

async function audit(admin: Sb, adminId: string, action: string, id: string, before: unknown, after: unknown) {
  const { error } = await admin.rpc("admin_log", {
    p_admin: adminId,
    p_action: action,
    p_target_type: "site_template",
    p_target_id: id,
    p_reason: null,
    p_before: before ?? null,
    p_after: after ?? null,
    p_approved_by: null,
  });
  if (error) console.error("[site-templates] admin_log", error.message);
}

const keyTaken = (e: { code?: string; message: string } | null) =>
  e && (e.code === "23505" || /duplicate key/i.test(e.message)) ? "That key is already used by another template." : e?.message;

export type TemplateListRow = {
  id: string;
  key: string;
  name: string;
  tags: string[];
  status: TemplateRow["status"];
  sort: number;
  previewPath: string | null;
  usedBy: number;
  publishedAt: string | null;
  /** The draft has changes that aren't published yet. */
  unpublished: boolean;
  swatches: string[];
};

/** Every template with how many sites use it and when it was last published. */
export async function listTemplates(admin: Sb): Promise<TemplateListRow[]> {
  const [{ data: rows }, { data: versions }, { data: sites }] = await Promise.all([
    admin.from("site_templates").select(COLS).order("sort").order("name"),
    admin.from("site_template_versions").select("template_id, version, published_at, snapshot"),
    admin.from("wedding_sites").select("template_id"),
  ]);
  const used = new Map<string, number>();
  for (const s of (sites ?? []) as { template_id: string | null }[]) if (s.template_id) used.set(s.template_id, (used.get(s.template_id) ?? 0) + 1);
  const vs = (versions ?? []) as { template_id: string; version: number; published_at: string; snapshot: Snapshot }[];
  return ((rows ?? []) as TemplateRow[]).map((t) => {
    const pub = vs.find((v) => v.template_id === t.id && v.version === t.published_version) ?? null;
    const d = TemplateDesign.safeParse(t.design);
    return {
      id: t.id,
      key: t.key,
      name: t.name,
      tags: t.tags ?? [],
      status: t.status,
      sort: t.sort,
      previewPath: t.preview_path,
      usedBy: used.get(t.id) ?? 0,
      publishedAt: pub?.published_at ?? null,
      unpublished: !pub || changedParts(pub.snapshot, snapshotOf(t)).length > 0,
      swatches: d.success ? d.data.palettes.map((p) => p.accent) : [],
    };
  });
}

export async function loadTemplate(admin: Sb, id: string): Promise<TemplateRow | null> {
  if (!uuid.safeParse(id).success) return null;
  const { data } = await admin.from("site_templates").select(COLS).eq("id", id).maybeSingle();
  return (data as TemplateRow | null) ?? null;
}

/** A new draft template, blank or copied from another. Returns its id. */
export async function createTemplate(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(CreateTemplateInput, input);
  if (!p.ok) return p;
  const i = p.data;
  let source: TemplateRow | null = null;
  if (i.from !== "blank") {
    source = await loadTemplate(admin, i.from);
    if (!source) return fail("The template to copy doesn't exist any more.");
  }
  const row = {
    key: i.key,
    name: i.name,
    description: source?.description ?? "",
    tags: source?.tags ?? [],
    status: "draft",
    design: source && TemplateDesign.safeParse(source.design).success ? source.design : blankDesign(),
    starter_sections: source?.starter_sections ?? defaultSections(),
    traditions: source?.traditions ?? { mode: "none", packs: [] },
    sort: (source?.sort ?? 100) + 1,
    created_by: adminId,
    updated_by: adminId,
  };
  const { data, error } = await admin.from("site_templates").insert(row).select("id").single();
  if (error || !data) return fail(keyTaken(error) ?? "Couldn't create the template.");
  const id = (data as { id: string }).id;
  await audit(admin, adminId, "site_template_create", id, null, { key: i.key, name: i.name, copied_from: source?.key ?? null });
  return ok({ id });
}

/** Save the working copy. Couples keep seeing the published version until it's published. */
export async function saveTemplateDraft(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(SaveTemplateInput, input);
  if (!p.ok) return p;
  const i = p.data;
  const before = await loadTemplate(admin, i.id);
  if (!before) return fail("That template doesn't exist any more.");
  if (before.status === "archived") return fail("This template is archived. Restore it before editing.");
  const keyLocked = before.published_version !== null;
  if (keyLocked && i.key !== before.key) return fail("The key can't change after the template is published.");

  // An image path that's new in this save must be one uploaded to this template's own folder.
  // (Paths already on the draft, e.g. copied from another template, are kept as they are.)
  const had = new Set(assetPaths(before.design, before.preview_path));
  for (const path of assetPaths(i.design, i.previewPath)) {
    if (had.has(path)) continue;
    if (!path.startsWith(`site-templates/${i.id}/`)) return fail("Upload images to this template before using them.");
    const bad = await verifyUpload("sites", path);
    if (bad) return fail(bad);
  }

  const cols = {
    ...(keyLocked ? {} : { key: i.key }),
    name: i.name,
    description: i.description,
    tags: [...new Set(i.tags)],
    sort: i.sort,
    preview_path: i.previewPath,
    design: i.design,
    starter_sections: i.starterSections,
    ...(i.traditions && { traditions: { mode: i.traditions.mode, packs: [...new Set(i.traditions.packs)] } }),
    updated_by: adminId,
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("site_templates").update(cols).eq("id", i.id);
  if (error) return fail(keyTaken(error) ?? error.message);
  await audit(
    admin,
    adminId,
    "site_template_update",
    i.id,
    { key: before.key, name: before.name, design: before.design },
    { key: keyLocked ? before.key : i.key, name: i.name, design: i.design }
  );
  return ok({ id: i.id });
}

/** Every uploaded image a template refers to: preview, texture and motif. */
export function assetPaths(design: unknown, previewPath: string | null): string[] {
  const d = (design ?? {}) as { pattern?: { kind?: string; path?: string }; motif?: { path?: string } };
  return [previewPath, d.pattern?.kind === "image" ? d.pattern.path : null, d.motif?.path].filter(
    (p): p is string => typeof p === "string" && p.length > 0
  );
}

/** A signed upload for a template image (preview, motif, texture), in the template's own folder. */
export async function requestTemplateUpload(admin: Sb, input: unknown) {
  const p = parseInput(TemplateUploadInput, input);
  if (!p.ok) return p;
  const problem = uploadProblem("sites", p.data.contentType, p.data.bytes);
  if (problem) return fail(problem);
  if (!(await loadTemplate(admin, p.data.templateId))) return fail("That template doesn't exist any more.");
  const path = `site-templates/${p.data.templateId}/${randomUUID()}.${p.data.contentType === "image/jpeg" ? "jpg" : "webp"}`;
  return ok({ path, ticket: await uploadTicket("sites", path, p.data) });
}

// ---------- publishing (step 4) ----------

/** What a published version stores: everything couples see from the template. */
export type Snapshot = {
  name: string;
  description: string;
  tags: string[];
  design: unknown;
  starter_sections: unknown;
  traditions: unknown;
  preview_path: string | null;
};

export const snapshotOf = (t: TemplateRow): Snapshot => ({
  name: t.name,
  description: t.description,
  tags: t.tags ?? [],
  design: t.design,
  starter_sections: t.starter_sections,
  traditions: t.traditions,
  preview_path: t.preview_path,
});

/** JSON with object keys sorted, so equal content compares equal whatever order it was stored in. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Plain-English names of what differs between two snapshots ("Colors", "Layout", ...). */
export function changedParts(a: Snapshot | null, b: Snapshot): string[] {
  if (!a) return ["First version"];
  const da = (a.design ?? {}) as Record<string, unknown>;
  const db = (b.design ?? {}) as Record<string, unknown>;
  const parts: [string, unknown, unknown][] = [
    ["Name", a.name, b.name],
    ["Description", a.description, b.description],
    ["Tags", a.tags, b.tags],
    ["Preview image", a.preview_path, b.preview_path],
    ["Colors", [da.palettes, da.defaultPalette], [db.palettes, db.defaultPalette]],
    ["Fonts", da.fonts, db.fonts],
    ["Layout", da.layout, db.layout],
    ["Pattern", da.pattern, db.pattern],
    ["Motif", da.motif, db.motif],
    ["Starter sections", a.starter_sections, b.starter_sections],
    ["Traditions", a.traditions, b.traditions],
  ];
  return parts.filter(([, x, y]) => stable(x) !== stable(y)).map(([n]) => n);
}

export type PublishCheck = { label: string; ok: boolean; detail?: string };

/** The publish checklist for the saved draft. Publishing is blocked until every check passes. */
export async function publishChecks(admin: Sb, t: TemplateRow): Promise<PublishCheck[]> {
  const design = TemplateDesign.safeParse(t.design);
  const traditions = TemplateTraditions.safeParse(t.traditions);
  const sections = z.array(SectionInput).max(20).safeParse(t.starter_sections);
  const packs = traditions.success ? traditions.data.packs : [];

  const [{ data: sameName }, { data: published }, { data: sitePalettes }] = await Promise.all([
    admin.from("site_templates").select("id").ilike("name", t.name.replace(/[%_\\]/g, "\\$&")).neq("id", t.id),
    // A pack is usable once a reviewer has signed off (it has live content) and it isn't archived.
    packs.length
      ? admin.from("tradition_packs").select("key").in("key", packs).not("published_snapshot", "is", null).neq("status", "archived")
      : Promise.resolve({ data: [] }),
    admin.from("wedding_sites").select("palette").eq("template_id", t.id).not("palette", "is", null),
  ]);

  const checks: PublishCheck[] = [];
  checks.push({ label: "The design is complete", ok: design.success, detail: design.success ? undefined : "Open each tab and save again." });
  if (design.success) {
    const failing = design.data.palettes.filter((p) => paletteContrast(p).some((c) => !c.ok)).map((p) => p.name);
    checks.push({
      label: "Every color set is easy to read (contrast)",
      ok: failing.length === 0,
      detail: failing.length ? `Fix: ${failing.join(", ")}` : undefined,
    });
    const keys = design.data.palettes.map((p) => p.key);
    const gone = [...new Set(((sitePalettes ?? []) as { palette: string }[]).map((s) => s.palette))].filter((k) => !keys.includes(k));
    checks.push({
      label: "Color sets that sites use are still there",
      ok: gone.length === 0,
      detail: gone.length ? `Sites use: ${gone.join(", ")}` : undefined,
    });
  }
  checks.push({ label: "A preview image is set", ok: !!t.preview_path, detail: t.preview_path ? undefined : "Add one on the Basics tab." });
  checks.push({
    label: "The name isn't used by another template",
    ok: !(sameName ?? []).length,
    detail: (sameName ?? []).length ? "Pick a different name." : undefined,
  });
  checks.push({ label: "The key is valid", ok: TEMPLATE_KEY.test(t.key) });
  const missing = packs.filter((k) => !((published ?? []) as { key: string }[]).some((p) => p.key === k));
  checks.push({
    label: "Its tradition packs are published",
    ok: traditions.success && missing.length === 0,
    detail: missing.length ? `Not published: ${missing.join(", ")}` : undefined,
  });
  checks.push({ label: "Starter sections are valid", ok: sections.success, detail: sections.success ? undefined : "Open Starter sections and save again." });
  return checks;
}

export async function usedByCount(admin: Sb, id: string): Promise<number> {
  const { count } = await admin.from("wedding_sites").select("project_id", { count: "exact", head: true }).eq("template_id", id);
  return count ?? 0;
}

/** Publish the saved draft as the next version. Checks first; the database publishes atomically. */
export async function publishTemplate(admin: Sb, adminId: string, id: string) {
  const t = await loadTemplate(admin, id);
  if (!t) return fail("That template doesn't exist any more.");
  if (t.status === "archived") return fail("Restore this template from the archive before publishing.");
  const failing = (await publishChecks(admin, t)).filter((c) => !c.ok);
  if (failing.length) return fail(`Not ready to publish: ${failing.map((c) => c.label.toLowerCase()).join("; ")}.`);
  const { data, error } = await admin.rpc("publish_site_template", { p_admin: adminId, p_template: id });
  if (error) return fail(error.message);
  return ok({ version: Number(data) });
}

export type VersionRow = { version: number; publishedAt: string; publishedBy: string | null; changes: string[]; live: boolean };

/** Published versions, newest first, each with what changed from the one before. */
export async function listVersions(admin: Sb, t: TemplateRow): Promise<VersionRow[]> {
  const { data } = await admin
    .from("site_template_versions")
    .select("version, published_at, published_by, snapshot")
    .eq("template_id", t.id)
    .order("version", { ascending: true });
  const rows = (data ?? []) as { version: number; published_at: string; published_by: string | null; snapshot: Snapshot }[];
  const ids = [...new Set(rows.map((r) => r.published_by).filter((x): x is string => !!x))];
  const { data: people } = ids.length
    ? await admin.from("profiles").select("id, full_name, email").in("id", ids)
    : { data: [] as { id: string; full_name: string | null; email: string | null }[] };
  const nameOf = (uid: string | null) => {
    const p = ((people ?? []) as { id: string; full_name: string | null; email: string | null }[]).find((x) => x.id === uid);
    return p ? p.full_name || p.email || "An admin" : null;
  };
  return rows
    .map((r, i) => ({
      version: r.version,
      publishedAt: r.published_at,
      publishedBy: nameOf(r.published_by),
      changes: changedParts(i ? rows[i - 1].snapshot : null, r.snapshot),
      live: r.version === t.published_version,
    }))
    .reverse();
}

/** Copy a published version back into the draft (Restore), or the live one (Discard changes).
 *  Nothing reaches couples until the draft is published again. */
export async function restoreVersion(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(z.object({ id: uuid, version: z.number().int().min(1) }), input);
  if (!p.ok) return p;
  const t = await loadTemplate(admin, p.data.id);
  if (!t) return fail("That template doesn't exist any more.");
  if (t.status === "archived") return fail("Restore this template from the archive first.");
  const { data } = await admin
    .from("site_template_versions")
    .select("snapshot")
    .eq("template_id", t.id)
    .eq("version", p.data.version)
    .maybeSingle();
  const snap = (data as { snapshot: Snapshot } | null)?.snapshot;
  if (!snap) return fail("That version doesn't exist.");
  const { error } = await admin
    .from("site_templates")
    .update({
      name: snap.name,
      description: snap.description ?? "",
      tags: snap.tags ?? [],
      design: snap.design,
      starter_sections: snap.starter_sections ?? [],
      traditions: snap.traditions ?? { mode: "none", packs: [] },
      preview_path: snap.preview_path ?? null,
      updated_by: adminId,
    })
    .eq("id", t.id);
  if (error) return fail(keyTaken(error) ?? error.message);
  const action = p.data.version === t.published_version ? "site_template_discard" : "site_template_restore";
  await audit(admin, adminId, action, t.id, { name: t.name }, { version: p.data.version });
  return ok({ id: t.id });
}

/** Archive hides a template from new couples; sites already on it keep their last published look. */
export async function setTemplateArchived(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(z.object({ id: uuid, archived: z.boolean() }), input);
  if (!p.ok) return p;
  const t = await loadTemplate(admin, p.data.id);
  if (!t) return fail("That template doesn't exist any more.");
  const status = p.data.archived ? "archived" : t.published_version !== null ? "published" : "draft";
  if (status === t.status) return ok({ status });
  if (p.data.archived && t.published_version === null) return fail("A template that was never published can be deleted instead.");
  const { error } = await admin.from("site_templates").update({ status, updated_by: adminId }).eq("id", t.id);
  if (error) return fail(error.message);
  await audit(admin, adminId, p.data.archived ? "site_template_archive" : "site_template_unarchive", t.id, { status: t.status }, { status });
  return ok({ status });
}

/** Delete a template that was never published (nothing can be using it) and its uploaded images. */
export async function deleteTemplate(admin: Sb, adminId: string, id: string) {
  const t = await loadTemplate(admin, id);
  if (!t) return fail("That template doesn't exist any more.");
  if (t.published_version !== null) return fail("A published template can't be deleted. Archive it instead.");
  if ((await usedByCount(admin, t.id)) > 0) return fail("Sites use this template, so it can't be deleted.");
  const { error } = await admin.from("site_templates").delete().eq("id", t.id).is("published_version", null);
  if (error) return fail(error.message);
  const own = assetPaths(t.design, t.preview_path).filter((x) => x.startsWith(`site-templates/${t.id}/`));
  if (own.length) await removeObjects("sites", own);
  await audit(admin, adminId, "site_template_delete", t.id, { key: t.key, name: t.name }, null);
  return ok({ id: t.id });
}
