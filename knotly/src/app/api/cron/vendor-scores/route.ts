// src/app/api/cron/vendor-scores/route.ts — nightly: recompute every vendor's Knotly Score.
// Reviews, verification and confirmed accounts already update it the moment they change (database
// triggers); this catches reply speed, which moves with every lead. Scheduled in vercel.json;
// Vercel Cron sends Authorization: Bearer $CRON_SECRET. Spec: vendor-social-links-knotly-score-spec.md.
import { supabaseAdmin as db } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { data, error } = await db.rpc("refresh_all_vendor_scores");
  if (error) {
    console.error("[cron/vendor-scores]", error.message);
    return new Response(error.message, { status: 500 });
  }
  return Response.json({ scored: typeof data === "number" ? data : 0 });
}
