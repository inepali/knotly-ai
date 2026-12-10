// src/lib/vendor-pricing.ts — the default (all-metro) vendor prices from pricing_config (Admin →
// Pricing), shared by the home page and /for-vendors so they never show different numbers.
// Returns null if they can't be read; pages then say "a small fee" instead of guessing.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { VendorPricing } from "@/lib/vendor-landing";
import { REFERRAL_CREDIT_CENTS } from "@/lib/referrals";
export { usd, leadFeeText } from "@/lib/lead-fee";

const BASE = "lead_fee_cents, reload_step_cents, reload_below_cents, signup_credit_cents, sms_free_monthly, website_assistant_cents, website_assistant_trial_days";

export async function loadVendorPricing(): Promise<VendorPricing | null> {
  try {
    const full = await supabaseAdmin.from("pricing_config").select(`${BASE}, referral_credit_cents`).is("metro_slug", null).maybeSingle();
    if (!full.error) return (full.data as VendorPricing | null) ?? null;
    // Before the dynamic-pricing migration (no referral_credit_cents column).
    const { data } = await supabaseAdmin.from("pricing_config").select(BASE).is("metro_slug", null).maybeSingle();
    return (data as VendorPricing | null) ?? null;
  } catch {
    return null;
  }
}

/** The referral reward in cents (Admin → Pricing), or the built-in default when it can't be read. */
export async function referralCreditCents(): Promise<number> {
  const p = await loadVendorPricing();
  return p?.referral_credit_cents ?? REFERRAL_CREDIT_CENTS;
}

/** A vendor's own prices: their metro's override, else the default (SQL vendor_pricing). */
export async function pricingForVendor(vendorId: string): Promise<{ lead_fee_cents: number } | null> {
  const { data, error } = await supabaseAdmin.rpc("vendor_pricing", { p_vendor: vendorId });
  if (error || !data) return null;
  const row = (Array.isArray(data) ? data[0] : data) as { lead_fee_cents?: number } | undefined;
  return typeof row?.lead_fee_cents === "number" ? { lead_fee_cents: row.lead_fee_cents } : null;
}



