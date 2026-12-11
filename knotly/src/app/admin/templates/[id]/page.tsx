// Admin → Website templates → one template: the designer (wedding-site-templates-admin-spec.md).
// Settings on the left, a live preview on the right. Saving changes the draft only.
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { blankDesign, changedParts, listVersions, loadTemplate, snapshotOf, type Snapshot } from "@/lib/site-template-admin";
import { TemplateDesign, TemplateTraditions } from "@/lib/site-templates";
import { packChoices } from "@/lib/tradition-pack-admin";
import { siteFontVariables } from "@/lib/site-fonts";
import { normalizeSections } from "@/lib/wedding-site";
import TemplateDesigner from "@/components/admin/templates/TemplateDesigner";

export const metadata = { title: "Edit template · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function TemplateDesignerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const t = await loadTemplate(supabaseAdmin, id);
  if (!t) notFound();
  const [{ count: usedBy }, { data: sites }] = await Promise.all([
    supabaseAdmin.from("wedding_sites").select("project_id", { count: "exact", head: true }).eq("template_id", t.id),
    // Published sites an admin can preview the draft with (real content instead of the sample).
    supabaseAdmin.from("wedding_sites").select("slug").not("published_at", "is", null).order("slug").limit(50),
  ]);
  const design = TemplateDesign.safeParse(t.design);
  const [versions, packs] = await Promise.all([listVersions(supabaseAdmin, t), packChoices(supabaseAdmin)]);
  const traditions = TemplateTraditions.safeParse(t.traditions);
  const { data: live } = t.published_version
    ? await supabaseAdmin.from("site_template_versions").select("snapshot").eq("template_id", t.id).eq("version", t.published_version).maybeSingle()
    : { data: null };
  const unpublished = changedParts((live as { snapshot: Snapshot } | null)?.snapshot ?? null, snapshotOf(t));

  return (
    <div className={siteFontVariables}>
      <TemplateDesigner
        // A publish, restore, discard or archive reloads the page: start the designer fresh then.
        key={`${t.status}-${t.published_version}-${t.updated_at}`}
        initial={{
          id: t.id,
          key: t.key,
          name: t.name,
          description: t.description,
          tags: t.tags ?? [],
          sort: t.sort,
          previewPath: t.preview_path,
          design: design.success ? design.data : blankDesign(),
          starterSections: normalizeSections(t.starter_sections),
          traditions: traditions.success ? traditions.data : { mode: "none", packs: [] },
        }}
        status={t.status}
        keyLocked={t.published_version !== null}
        publishedVersion={t.published_version}
        unpublishedChanges={t.published_version !== null ? unpublished : []}
        versions={versions}
        packs={packs}
        usedBy={usedBy ?? 0}
        designWasInvalid={!design.success}
        sites={((sites ?? []) as { slug: string }[]).map((s) => s.slug)}
      />
    </div>
  );
}
