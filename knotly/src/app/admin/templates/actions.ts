"use server";
// Admin → Templates server actions (wedding-site-templates-admin-spec.md). Any admin (admin or
// owner) can create and edit templates; each action re-checks the admin, then uses the service role.
import { revalidatePath } from "next/cache";
import { adminOrError } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadPublicSite } from "@/lib/public-site";
import {
  createTemplate,
  requestTemplateUpload,
  saveTemplateDraft,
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
