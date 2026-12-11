// Admin → Tradition packs (wedding-site-templates-admin-spec.md). The events, "Our traditions"
// explainers and FAQs that templates offer couples. A reviewer from the tradition signs off before
// a pack goes live; edits to a live pack wait for a new review while the old content stays live.
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { listPacks } from "@/lib/tradition-pack-admin";
import PackList from "@/components/admin/traditions/PackList";

export const metadata = { title: "Tradition packs · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function TraditionsPage() {
  await requireAdmin();
  const rows = await listPacks(supabaseAdmin);
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Tradition packs</h1>
      <p className="mt-1 max-w-2xl text-sm text-gray-600">
        Events, &ldquo;Our traditions&rdquo; explanations and FAQs that couples can add to their wedding website. Someone from
        the tradition reviews each pack before it goes live. Editing a live pack sends it back for review; couples keep the
        approved version until then.
      </p>
      <PackList rows={rows} />
    </div>
  );
}
