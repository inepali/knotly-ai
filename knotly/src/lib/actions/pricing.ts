// src/lib/actions/pricing.ts — admin-set pricing (pricing_config), per metro with a default row.
// Money is in cents here; the admin form shows dollars. Changes apply to NEW estimates, texts and
// reloads: an estimate keeps the fee it was sent with (quotes.lead_fee_cents).
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";

const cents = (max: number) => z.number().int().min(0).max(max);

export const PricingInput = z
  .object({
    metroSlug: z.string().min(1).max(80).nullable(), // null = the default for every metro
    leadFeeCents: cents(10_000),
    reloadStepCents: cents(100_000).min(100),
    reloadMaxSteps: z.number().int().min(1).max(20),
    reloadBelowCents: cents(100_000),
    signupCreditCents: cents(100_000),
    smsFreeMonthly: z.number().int().min(0).max(10_000),
    smsOverageCents: cents(1_000),
    // Direct requests (client-direct-request-spec.md §7). Optional so older callers keep working.
    directRequestFeeCents: cents(10_000).optional(),
    directRequestExpiryHours: z.number().int().min(1).max(720).optional(),
    directRequestMsgLimit: z.number().int().min(0).max(20).optional(),
    directRequestMaxReoffers: z.number().int().min(0).max(10).optional(),
    defaultRequestCap: z.number().int().min(1).max(50).optional(),
    lowOfferThresholdPct: z.number().int().min(1).max(100).optional(),
    marketPriceMinSample: z.number().int().min(1).max(100).optional(),
    // Coverage areas (vendor-coverage-areas-spec.md §2): metro and city prices, set independently.
    coverageMetroCents: cents(100_000).optional(),
    coverageCityCents: cents(100_000).optional(),
  })
  .refine((p) => p.reloadStepCents * p.reloadMaxSteps <= 100_000, {
    message: "The largest reload (step × max) can't be over $1,000.",
    path: ["reloadMaxSteps"],
  });
export type PricingInput = z.input<typeof PricingInput>;

export type PricingRow = {
  metro_slug: string | null;
  lead_fee_cents: number;
  reload_step_cents: number;
  reload_max_steps: number;
  reload_below_cents: number;
  signup_credit_cents: number;
  sms_free_monthly: number;
  sms_overage_cents: number;
  direct_request_fee_cents?: number;
  direct_request_expiry_hours?: number;
  direct_request_msg_limit?: number;
  direct_request_max_reoffers?: number;
  default_request_cap?: number;
  low_offer_threshold_pct?: number;
  market_price_min_sample?: number;
  coverage_metro_cents?: number;
  coverage_city_cents?: number;
  updated_at: string;
};

export const toRow = (p: z.output<typeof PricingInput>) => ({
  lead_fee_cents: p.leadFeeCents,
  reload_step_cents: p.reloadStepCents,
  reload_max_steps: p.reloadMaxSteps,
  reload_below_cents: p.reloadBelowCents,
  signup_credit_cents: p.signupCreditCents,
  sms_free_monthly: p.smsFreeMonthly,
  sms_overage_cents: p.smsOverageCents,
  ...defined({
    direct_request_fee_cents: p.directRequestFeeCents,
    direct_request_expiry_hours: p.directRequestExpiryHours,
    direct_request_msg_limit: p.directRequestMsgLimit,
    direct_request_max_reoffers: p.directRequestMaxReoffers,
    default_request_cap: p.defaultRequestCap,
    low_offer_threshold_pct: p.lowOfferThresholdPct,
    market_price_min_sample: p.marketPriceMinSample,
    coverage_metro_cents: p.coverageMetroCents,
    coverage_city_cents: p.coverageCityCents,
  }),
});

/** Only the keys that were given, so a form without the direct-request fields leaves them as they are. */
function defined<T extends Record<string, number | undefined>>(o: T) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<Record<keyof T, number>>;
}

/** Default row first, then metro overrides; plus metros without one. Service-role read. */
export async function loadPricing(admin: Sb) {
  const [{ data: rows }, { data: metros }] = await Promise.all([
    admin
      .from("pricing_config")
      .select("metro_slug, lead_fee_cents, reload_step_cents, reload_max_steps, reload_below_cents, signup_credit_cents, sms_free_monthly, sms_overage_cents, " +
          "direct_request_fee_cents, direct_request_expiry_hours, direct_request_msg_limit, direct_request_max_reoffers, default_request_cap, low_offer_threshold_pct, market_price_min_sample, coverage_metro_cents, coverage_city_cents, updated_at")
      .order("metro_slug", { ascending: true, nullsFirst: true }),
    admin.from("metros").select("slug, name, state").order("name"),
  ]);
  const all = (rows ?? []) as unknown as PricingRow[];
  const used = new Set(all.map((r) => r.metro_slug));
  return {
    rows: all,
    metros: (metros ?? []) as { slug: string; name: string; state: string }[],
    metrosWithoutOverride: ((metros ?? []) as { slug: string; name: string; state: string }[]).filter((m) => !used.has(m.slug)),
  };
}

/** Save the default row or a metro's override (created if missing). */
export async function savePricing(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(PricingInput, input);
  if (!p.ok) return p;
  const row = { ...toRow(p.data), updated_at: new Date().toISOString(), updated_by: adminId };
  if (p.data.metroSlug === null) {
    const { error } = await admin.from("pricing_config").update(row).is("metro_slug", null);
    return error ? fail(error.message) : ok({ saved: "default" });
  }
  const { data: metro } = await admin.from("metros").select("slug").eq("slug", p.data.metroSlug).maybeSingle();
  if (!metro) return fail("That metro doesn't exist.");
  const { error } = await admin
    .from("pricing_config")
    .upsert({ metro_slug: p.data.metroSlug, ...row }, { onConflict: "metro_slug" });
  return error ? fail(error.message) : ok({ saved: p.data.metroSlug });
}

export const RemoveMetroPricingInput = z.object({ metroSlug: z.string().min(1).max(80) });

/** Drop a metro's override: it goes back to the default prices. The default row can't be removed. */
export async function removeMetroPricing(admin: Sb, input: unknown) {
  const p = parseInput(RemoveMetroPricingInput, input);
  if (!p.ok) return p;
  const { error } = await admin.from("pricing_config").delete().eq("metro_slug", p.data.metroSlug);
  return error ? fail(error.message) : ok({ removed: p.data.metroSlug });
}

/** "12.50" → 1250; "" / junk → NaN (the schema then refuses it). */
export const dollarsToCents = (s: string) => {
  const t = s.trim().replace(/^\$/, "");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Math.round(Number(t) * 100) : Number.NaN;
};
export const centsToDollars = (c: number) => (c / 100).toFixed(2);

// Coverage-area settings that apply to every vendor (kept on the default row): the Founder
// discount, the largest city radius and how many areas a vendor can add.
export const CoverageSettingsInput = z.object({
  founderDiscountPct: z.number().int().min(0, "0–100%.").max(100, "0–100%."),
  cityMaxRadius: z.number().int().min(10, "At least 10 miles.").max(150, "At most 150 miles."),
  maxAreas: z.number().int().min(0).max(20, "At most 20 areas."),
});
export type CoverageSettingsInput = z.input<typeof CoverageSettingsInput>;

export async function saveCoverageSettings(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(CoverageSettingsInput, input);
  if (!p.ok) return p;
  const { error } = await admin
    .from("pricing_config")
    .update({
      coverage_founder_discount_pct: p.data.founderDiscountPct,
      coverage_city_max_radius: p.data.cityMaxRadius,
      coverage_max_areas: p.data.maxAreas,
      updated_at: new Date().toISOString(),
      updated_by: adminId,
    })
    .is("metro_slug", null);
  return error ? fail(error.message) : ok({ saved: "coverage" });
}
