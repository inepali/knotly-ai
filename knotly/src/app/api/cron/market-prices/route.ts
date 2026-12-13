// src/app/api/cron/market-prices/route.ts — nightly: recompute market_prices (median package prices
// per category and metro, test vendors left out) for the low-offer warning on direct requests
// (client-direct-request-spec.md §2). Scheduled in vercel.json; Vercel Cron sends
// Authorization: Bearer $CRON_SECRET.
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { cronUnauthorized } from "@/lib/cron";

export async function GET(req: Request) {
  const denied = cronUnauthorized(req);
  if (denied) return denied;
  const { data, error } = await db.rpc("refresh_market_prices");
  if (error) {
    console.error("[cron/market-prices]", error.message);
    return new Response(error.message, { status: 500 });
  }
  return Response.json({ rows: typeof data === "number" ? data : 0 });
}
