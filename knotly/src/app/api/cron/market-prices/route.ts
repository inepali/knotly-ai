// src/app/api/cron/market-prices/route.ts — nightly: recompute market_prices (median package prices
// per category and metro, test vendors left out) for the low-offer warning on direct requests
// (client-direct-request-spec.md §2). Scheduled in vercel.json; Vercel Cron sends
// Authorization: Bearer $CRON_SECRET.
import { supabaseAdmin as db } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { data, error } = await db.rpc("refresh_market_prices");
  if (error) {
    console.error("[cron/market-prices]", error.message);
    return new Response(error.message, { status: 500 });
  }
  return Response.json({ rows: typeof data === "number" ? data : 0 });
}
