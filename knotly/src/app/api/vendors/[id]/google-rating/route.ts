// src/app/api/vendors/[id]/google-rating/route.ts — the live Google rating on a vendor's public page.
//   GET → { rating: 4.9, count: 132 } | { rating: null }
// Fetched in the browser after the page loads so the (cached) page never holds Google content:
// Google's terms allow keeping only the place id. Never cached here either. Rate-limited per visitor
// because every call is a paid Places request. Spec: vendor-social-links-knotly-score-spec.md.
import { supabaseAdmin } from "@/lib/supabase/admin";
import { placeRating, placesEnabled } from "@/lib/places";
import { takeHelpQuota } from "@/lib/help-limit";
import { hashIp } from "@/lib/public-chat-session";

const NO_STORE = { "Cache-Control": "no-store" };
const RATINGS_PER_VISITOR_PER_DAY = 60;
const none = () => Response.json({ rating: null }, { headers: NO_STORE });

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!placesEnabled() || !/^[0-9a-f-]{36}$/i.test(id)) return none();

  // Published vendors only (the same rule as their public page).
  const { data: link } = await supabaseAdmin
    .from("vendor_social_links")
    .select("place_id, vendors!inner(published)")
    .eq("vendor_id", id)
    .eq("platform", "google")
    .eq("vendors.published", true)
    .maybeSingle();
  const placeId = (link as { place_id?: string | null } | null)?.place_id;
  if (!placeId) return none();

  const visitor = hashIp(req.headers.get("x-forwarded-for"));
  if (!(await takeHelpQuota(`google-rating:${visitor}`, RATINGS_PER_VISITOR_PER_DAY))) return none();

  const r = await placeRating(placeId);
  return Response.json(r ? { rating: r.rating, count: r.count } : { rating: null }, { headers: NO_STORE });
}
