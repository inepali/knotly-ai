// src/lib/referral-cookie.ts — the referral code from a /join link, saved at vendor sign-up.
import "server-only";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { REFERRAL_COOKIE, ReferralCode } from "@/lib/referrals";

/** Never throws: sign-up must not fail because of a referral. */
export async function captureReferralFromCookie(userId: string): Promise<void> {
  try {
    const jar = await cookies();
    const raw = jar.get(REFERRAL_COOKIE)?.value;
    if (!raw) return;
    const code = ReferralCode.safeParse(raw);
    if (code.success) {
      const { error } = await supabaseAdmin.rpc("record_referral_intent", { p_user: userId, p_code: code.data });
      if (error) console.error("[referrals] record intent", error.message);
    }
    jar.delete(REFERRAL_COOKIE);
  } catch (err) {
    console.error("[referrals] capture", err instanceof Error ? err.message : err);
  }
}
