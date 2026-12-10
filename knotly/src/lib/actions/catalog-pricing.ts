// src/lib/actions/catalog-pricing.ts — prices admins change without a deploy (Admin → Pricing):
// couple add-on and bundle prices (addon_catalog) and the vendor referral reward
// (pricing_config.referral_credit_cents). Checkout already prices from addon_catalog on the
// server, so a change applies to the next purchase; past purchases keep what was paid.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";

export type AddonPriceRow = {
  key: string;
  name: string;
  kind: "one_time" | "bundle";
  price_cents: number;
  active: boolean;
  includes: string[];
  sort: number;
  updated_at: string | null;
};

export async function loadAddonCatalog(admin: Sb): Promise<AddonPriceRow[]> {
  const full = await admin.from("addon_catalog").select("key, name, kind, price_cents, active, includes, sort, updated_at").order("sort");
  if (!full.error) return (full.data ?? []) as AddonPriceRow[];
  // Before the dynamic-pricing migration (no updated_at).
  const { data } = await admin.from("addon_catalog").select("key, name, kind, price_cents, active, includes, sort").order("sort");
  return ((data ?? []) as Omit<AddonPriceRow, "updated_at">[]).map((r) => ({ ...r, updated_at: null }));
}

export const AddonPricingInput = z.object({
  items: z
    .array(
      z.object({
        key: z.string().min(1).max(60),
        priceCents: z.number().int().min(0, "Prices can't be negative.").max(100_000, "Keep each price at $1,000 or less."),
        active: z.boolean(),
      })
    )
    .min(1)
    .max(50),
});
export type AddonPricingInput = z.input<typeof AddonPricingInput>;

/** Bundles that would cost more than buying their add-ons one by one (with the new prices). */
export function overpricedBundles(rows: { key: string; name: string; kind: string; price_cents: number; includes: string[] }[]) {
  const price = new Map(rows.map((r) => [r.key, r.price_cents]));
  return rows
    .filter((r) => r.kind === "bundle")
    .filter((b) => b.price_cents > b.includes.reduce((s, k) => s + (price.get(k) ?? 0), 0))
    .map((b) => b.name);
}

/** Save add-on prices and on/off. Only rows that changed are written, and each change is logged. */
export async function saveAddonPricing(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(AddonPricingInput, input);
  if (!p.ok) return p;
  const current = await loadAddonCatalog(admin);
  const byKey = new Map(current.map((r) => [r.key, r]));
  const unknown = p.data.items.find((i) => !byKey.has(i.key));
  if (unknown) return fail(`Unknown add-on: ${unknown.key}.`);

  const next = current.map((r) => {
    const i = p.data.items.find((x) => x.key === r.key);
    return i ? { ...r, price_cents: i.priceCents, active: i.active } : r;
  });
  const bad = overpricedBundles(next.filter((r) => r.active));
  if (bad.length) return fail(`${bad.join(", ")} would cost more than buying its add-ons separately. Lower the bundle price or raise the add-ons.`);

  const changed = p.data.items.filter((i) => {
    const r = byKey.get(i.key)!;
    return r.price_cents !== i.priceCents || r.active !== i.active;
  });
  for (const i of changed) {
    const before = byKey.get(i.key)!;
    const { error } = await admin
      .from("addon_catalog")
      .update({ price_cents: i.priceCents, active: i.active, updated_at: new Date().toISOString(), updated_by: adminId })
      .eq("key", i.key);
    if (error) return fail(error.message);
    const { error: logError } = await admin.rpc("admin_log", {
      p_admin: adminId,
      p_action: "addon_price_update",
      p_target_type: "addon",
      p_target_id: i.key,
      p_reason: null,
      p_before: { price_cents: before.price_cents, active: before.active },
      p_after: { price_cents: i.priceCents, active: i.active },
      p_approved_by: null,
    });
    if (logError) console.error("[catalog-pricing] admin_log", logError.message);
  }
  return ok({ changed: changed.length });
}

export const ReferralRewardInput = z.object({
  referralCreditCents: z.number().int().min(0, "The reward can't be negative.").max(100_000, "Keep the reward at $1,000 or less."),
});
export type ReferralRewardInput = z.input<typeof ReferralRewardInput>;

/** The referral reward (default pricing row only). Applies to referrals paid from now on. */
export async function saveReferralReward(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(ReferralRewardInput, input);
  if (!p.ok) return p;
  const { error } = await admin
    .from("pricing_config")
    .update({ referral_credit_cents: p.data.referralCreditCents, updated_at: new Date().toISOString(), updated_by: adminId })
    .is("metro_slug", null);
  return error ? fail(error.message) : ok({ saved: true });
}
