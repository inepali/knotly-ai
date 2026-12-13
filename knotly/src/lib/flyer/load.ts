// src/lib/flyer/load.ts — everything the referral flyer shows for the signed-in vendor, read on the
// server (vendor-referral-flyer-spec.md §2). The code and names always come from the vendor's own
// row, never from the request, so nobody can print a flyer with someone else's code.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadVendorPricing } from "@/lib/vendor-pricing";
import { joinUrl } from "@/lib/referrals";
import { requestSiteUrl } from "@/lib/site";
import { FLYER_DEFAULT_LAUNCH_LINE, flyerReferredLine, flyerRewardLine } from "./copy";

export type FlyerData = {
  url: string;
  code: string;
  referredLine: string;
  rewardLine: string;
  launchLine: string;
};

/** Admin-editable pill text (app_settings.flyer_launch_line); the default when unset or unreadable. */
export async function loadFlyerLaunchLine() {
  try {
    const { data } = await supabaseAdmin.from("app_settings").select("value").eq("key", "flyer_launch_line").maybeSingle();
    const v = typeof data?.value === "string" ? data.value.trim() : "";
    return v ? v.slice(0, 80) : FLYER_DEFAULT_LAUNCH_LINE;
  } catch {
    return FLYER_DEFAULT_LAUNCH_LINE;
  }
}

/** The flyer's content for this vendor, or null when they have no referral code yet. */
export async function loadFlyerData(sb: SupabaseClient, vendorId: string): Promise<FlyerData | null> {
  const [{ data: v }, { data: prof }, pricing, launchLine, base] = await Promise.all([
    sb.from("vendors").select("business_name, referral_code").eq("id", vendorId).maybeSingle(),
    sb.from("profiles").select("full_name").eq("id", vendorId).maybeSingle(),
    loadVendorPricing(),
    loadFlyerLaunchLine(),
    requestSiteUrl(),
  ]);
  const code = (v?.referral_code as string | null | undefined) ?? null;
  if (!code) return null;
  const business = ((v?.business_name as string | null | undefined) ?? "").trim() || "a Knotly vendor";
  return {
    url: joinUrl(base, code),
    code,
    referredLine: flyerReferredLine(prof?.full_name as string | null | undefined, business),
    // Amount from Admin → Pricing; when it can't be read the line names no number.
    rewardLine: flyerRewardLine(pricing?.referral_credit_cents ?? null, code),
    launchLine,
  };
}
