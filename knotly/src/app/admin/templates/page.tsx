// Admin → Website templates (wedding-site-templates-admin-spec.md). The designs couples choose for
// their wedding website. Any admin can create and edit; couples only ever see published versions.
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { listTemplates } from "@/lib/site-template-admin";
import TemplateList from "@/components/admin/templates/TemplateList";

export const metadata = { title: "Website templates · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  await requireAdmin();
  const rows = await listTemplates(supabaseAdmin);
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Website templates</h1>
      <p className="mt-1 max-w-2xl text-sm text-gray-600">
        The designs couples choose for their wedding website. Edit a template as a draft and preview it; couples
        keep seeing the published version until it&apos;s published.
      </p>
      <TemplateList rows={rows} />
    </div>
  );
}
