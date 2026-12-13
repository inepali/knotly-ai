// Admin: metro areas (metro-areas-spec.md). The Metro Area dropdown couples and vendors see, and
// the city listing pages, all come from here. Any admin can add, edit, switch off and back on.
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadMetros, metroUsage } from "@/lib/metros";
import { listedVendors } from "@/lib/public-listing";
import { isIndexable, isIndexableVendor } from "@/lib/listing";
import MetroAdmin from "@/components/admin/MetroAdmin";
import { paidVendorsByMetro } from "@/lib/actions/coverage-areas";

export const metadata = { title: "Metro areas · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function MetrosPage() {
  await requireAdmin();
  const [metros, usage, listed, { data: regions }, paid, { data: coverageRows }] = await Promise.all([
    loadMetros(supabaseAdmin),
    metroUsage(supabaseAdmin),
    listedVendors(null).catch(() => []),
    supabaseAdmin.from("launch_regions").select("code").eq("active", true),
    // Paid coverage areas (vendor-coverage-areas-spec.md §3).
    paidVendorsByMetro(supabaseAdmin).catch(() => ({}) as Record<string, number>),
    supabaseAdmin.from("metros").select("slug, coverage_enabled"),
  ]);
  const offered = new Map(((coverageRows ?? []) as { slug: string; coverage_enabled: boolean }[]).map((r) => [r.slug, r.coverage_enabled]));

  // A metro's listing pages are live in search when any category there has enough indexable vendors.
  const perCategory = new Map<string, number>();
  for (const r of listed.filter(isIndexableVendor)) {
    const k = `${r.listing_metro}|${r.category}`;
    perCategory.set(k, (perCategory.get(k) ?? 0) + 1);
  }
  const live = new Set([...perCategory].filter(([, n]) => isIndexable(n)).map(([k]) => k.split("|")[0]));

  const rows = metros.map((m) => ({
    slug: m.slug,
    name: m.name,
    state: m.state,
    label: m.label,
    covers: m.covers,
    active: m.active,
    radiusMiles: m.radius_miles,
    sortOrder: m.sort_order,
    updatedAt: m.updated_at,
    vendors: usage.vendors.get(m.slug) ?? 0,
    projects: usage.projects.get(m.slug) ?? 0,
    listingLive: m.active && live.has(m.slug),
    paidVendors: paid[m.slug] ?? 0,
    coverageEnabled: offered.get(m.slug) ?? true,
  }));

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Metro areas</h1>
      <p className="mt-1 max-w-2xl text-sm text-gray-600">
        The Metro Area couples and vendors pick, and the city listing pages. The name you give each metro is shown
        exactly as typed. A switched-off metro stays on the weddings and vendors that already use it, but no one new
        can pick it and its listing pages leave search.
      </p>
      <MetroAdmin rows={rows} launchStates={((regions ?? []) as { code: string }[]).map((r) => r.code)} />
    </div>
  );
}
