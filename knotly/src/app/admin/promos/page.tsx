// Admin: homepage promos (home-promos-spec.md). Announcements, promotions and specials shown above
// the hero on /for-vendors (served at "/" until public release). Any admin can add, edit, preview, switch on/off and delete.
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadPromos } from "@/lib/home-promos";
import PromoAdmin from "@/components/admin/PromoAdmin";
import { loadFounderSpots } from "@/lib/founders";

export const metadata = { title: "Homepage promos · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function PromosPage() {
  await requireAdmin();
  const [rows, spots] = await Promise.all([loadPromos(supabaseAdmin), loadFounderSpots(supabaseAdmin)]);
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Homepage promos</h1>
      <p className="mt-1 max-w-2xl text-sm text-gray-600">
        Announcements, promotions and specials at the top of the For Vendors page (the home page until public release). Pick one of four templates, preview it, then switch
        it on. Up to three show at once, lowest order first; card promos share one row.
      </p>
      <PromoAdmin rows={rows} spots={spots} />
    </div>
  );
}
