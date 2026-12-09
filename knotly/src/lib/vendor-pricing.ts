// src/lib/vendor-pricing.ts — the default (all-metro) vendor prices from pricing_config (Admin →
// Pricing), shared by the home page and /for-vendors so they never show different numbers.
// Returns null if they can't be read; pages then say "a small fee" instead of guessing.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { VendorPricing } from "@/lib/vendor-landing";

export async function loadVendorPricing(): Promise<VendorPricing | null> {
  try {
    const { data } = await supabaseAdmin
      .from("pricing_config")
      .select("lead_fee_cents, reload_step_cents, reload_below_cents, signup_credit_cents, sms_free_monthly, website_assistant_cents, website_assistant_trial_days")
      .is("metro_slug", null)
      .maybeSingle();
    return (data as VendorPricing | null) ?? null;
  } catch {
    return null;
  }
}

export const usd = (cents: number) => (cents % 100 ? `$${(cents / 100).toFixed(2)}` : `$${cents / 100}`);
