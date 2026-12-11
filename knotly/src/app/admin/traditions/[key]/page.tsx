// Admin → Tradition packs → one pack: its items, and the review and publish flow.
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadPack } from "@/lib/tradition-pack-admin";
import { VENDOR_CATEGORIES } from "@/lib/categories";
import PackEditor from "@/components/admin/traditions/PackEditor";

export const metadata = { title: "Edit tradition pack · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function PackPage({ params }: { params: Promise<{ key: string }> }) {
  await requireAdmin();
  const { key } = await params;
  const found = await loadPack(supabaseAdmin, key);
  if (!found) notFound();
  const { pack, items } = found;
  return (
    <PackEditor
      key={pack.updated_at}
      pack={{
        key: pack.key,
        name: pack.name,
        description: pack.description,
        status: pack.status,
        live: pack.published_snapshot !== null,
        reviewer: pack.reviewed_by_name,
        reviewedAt: pack.reviewed_at,
        reviewNote: pack.review_note,
        publishedAt: pack.published_at,
      }}
      items={items}
      categories={VENDOR_CATEGORIES.map((c) => ({ slug: c.slug, name: c.name }))}
    />
  );
}
