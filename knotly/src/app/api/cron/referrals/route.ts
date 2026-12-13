// src/app/api/cron/referrals/route.ts — nightly: referrals no longer expire (Dec 13, 2026; the RPC finds
// nothing to expire), and
// send any referral-reward emails still owed (vendor-referrals-verification-spec.md).
// Scheduled in vercel.json; Vercel Cron sends Authorization: Bearer $CRON_SECRET.
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { sendReferralRewardEmails } from "@/lib/referral-emails";
import { cronUnauthorized } from "@/lib/cron";

export async function GET(req: Request) {
  const denied = cronUnauthorized(req);
  if (denied) return denied;
  const { data, error } = await db.rpc("expire_vendor_referrals");
  if (error) {
    console.error("[cron/referrals]", error.message);
    return new Response(error.message, { status: 500 });
  }
  const emailed = await sendReferralRewardEmails();
  return Response.json({ expired: typeof data === "number" ? data : 0, emailed });
}
