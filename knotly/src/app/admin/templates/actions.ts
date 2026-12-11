"use server";
// Admin → Templates server actions (wedding-site-templates-admin-spec.md). Any admin (admin or
// owner) can create and edit templates; each action re-checks the admin, then uses the service role.
import { revalidatePath } from "next/cache";
import { adminOrError } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadPublicSite } from "@/lib/public-site";
import {
  createTemplate,
  deleteTemplate,
  loadTemplate,
  publishChecks,
  publishTemplate,
  requestTemplateUpload,
  restoreVersion,
  saveTemplateDraft,
  setTemplateArchived,
  usedByCount,
  type SaveTemplateInput,
} from "@/lib/site-template-admin";

type Fail = { ok: false; error: string };

export async function createTemplateAction(input: { name: string; key: string; from: string }): Promise<{ ok: true; id: string } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await createTemplate(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin/templates");
  return { ok: true, id: r.data.id };
}

export async function saveTemplateDraftAction(input: SaveTemplateInput): Promise<{ ok: true } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await saveTemplateDraft(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin/templates");
  revalidatePath(`/admin/templates/${r.data.id}`);
  return { ok: true };
}

export async function requestTemplateUploadAction(input: { templateId: string; contentType: string; bytes: number }) {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  return requestTemplateUpload(supabaseAdmin, input);
}

/** A real wedding site's content for the designer preview (admins only). Never sends the
 *  password hash; the preview shows the content with the draft design on top. */
export async function loadPreviewSiteAction(slug: string) {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const site = await loadPublicSite(String(slug).slice(0, 60));
  if (!site) return { ok: false as const, error: "That site isn't published." };
  return { ok: true as const, site: { ...site, passwordHash: null } };
}

// ---------- publishing (step 4) ----------

/** Couple sites render from the published design; refresh every wedding site page. */
function refreshTemplate(id: string) {
  revalidatePath("/admin/templates");
  revalidatePath(`/admin/templates/${id}`);
  revalidatePath("/w/[slug]", "layout");
}

export async function publishChecksAction(id: string) {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  const t = await loadTemplate(supabaseAdmin, id);
  if (!t) return { ok: false as const, error: "That template doesn't exist any more." };
  const [checks, usedBy] = await Promise.all([publishChecks(supabaseAdmin, t), usedByCount(supabaseAdmin, t.id)]);
  return { ok: true as const, checks, usedBy };
}

export async function publishTemplateAction(id: string): Promise<{ ok: true; version: number } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await publishTemplate(supabaseAdmin, me.userId, id);
  if (!r.ok) return { ok: false, error: r.error };
  refreshTemplate(id);
  return { ok: true, version: r.data.version };
}

export async function restoreVersionAction(id: string, version: number): Promise<{ ok: true } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await restoreVersion(supabaseAdmin, me.userId, { id, version });
  if (!r.ok) return { ok: false, error: r.error };
  refreshTemplate(id);
  return { ok: true };
}

export async function setTemplateArchivedAction(id: string, archived: boolean): Promise<{ ok: true } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await setTemplateArchived(supabaseAdmin, me.userId, { id, archived });
  if (!r.ok) return { ok: false, error: r.error };
  refreshTemplate(id);
  return { ok: true };
}

export async function deleteTemplateAction(id: string): Promise<{ ok: true } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await deleteTemplate(supabaseAdmin, me.userId, id);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin/templates");
  return { ok: true };
}
