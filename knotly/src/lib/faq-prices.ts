// src/lib/faq-prices.ts — the live prices /faq quotes (Admin → Pricing and addon_catalog).
// Each read fails soft: a price that can't be read is left out and the answer drops the number.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadVendorPricing } from "@/lib/vendor-pricing";
import { REFERRAL_CREDIT_CENTS } from "@/lib/referrals";
import type { FaqPrices } from "@/lib/faq";

async function coverageCityCents(): Promise<number | null> {
  try {
    const { data, error } = await supabaseAdmin.from("pricing_config").select("coverage_city_cents").is("metro_slug", null).maybeSingle();
    if (error) return null; // before the coverage-areas migration
    const c = (data as { coverage_city_cents?: number } | null)?.coverage_city_cents;
    return typeof c === "number" ? c : null;
  } catch {
    return null;
  }
}

/** One add-on price, only when every active one-time add-on costs the same (as on the couple page). */
async function addonCents(): Promise<number | null> {
  try {
    const { data } = await supabaseAdmin.from("addon_catalog").select("price_cents").eq("active", true).eq("kind", "one_time");
    const prices = ((data ?? []) as { price_cents: number }[]).map((r) => r.price_cents);
    return prices.length && prices.every((p) => p === prices[0]) ? prices[0] : null;
  } catch {
    return null;
  }
}

export async function loadFaqPrices(): Promise<FaqPrices> {
  const [vendor, city, addon] = await Promise.all([loadVendorPricing(), coverageCityCents(), addonCents()]);
  return {
    vendor,
    referralCents: vendor ? (vendor.referral_credit_cents ?? REFERRAL_CREDIT_CENTS) : null,
    coverageCityCents: city,
    addonCents: addon,
  };
}
