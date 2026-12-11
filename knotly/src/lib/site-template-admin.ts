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
import { TemplateDesign, legacyDesign, type TemplateDesign as Design } from "./site-templates";
import { uploadProblem, uploadTicket, verifyUpload } from "@/lib/storage";

export const TEMPLATE_KEY = /^[a-z0-9](?:[a-z0-9_]{1,38}[a-z0-9])$/;

/** "Red Thread" → "red_thread". */
export const suggestTemplateKey = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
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
    admin.from("site_template_versions").select("template_id, version, published_at"),
    admin.from("wedding_sites").select("template_id"),
  ]);
  const used = new Map<string, number>();
  for (const s of (sites ?? []) as { template_id: string | null }[]) if (s.template_id) used.set(s.template_id, (used.get(s.template_id) ?? 0) + 1);
  const vs = (versions ?? []) as { template_id: string; version: number; published_at: string }[];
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
      unpublished: !pub || new Date(t.updated_at).getTime() > new Date(pub.published_at).getTime() + 1000,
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
