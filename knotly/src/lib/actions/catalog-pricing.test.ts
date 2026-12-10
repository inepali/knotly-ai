import { describe, it, expect } from "vitest";
import { overpricedBundles, saveAddonPricing, saveReferralReward } from "./catalog-pricing";
import { mockSb } from "./test-utils";

const catalog = [
  { key: "website", name: "Wedding Website", kind: "one_time", price_cents: 500, active: true, includes: [], sort: 10, updated_at: null },
  { key: "rsvp", name: "RSVP", kind: "one_time", price_cents: 500, active: true, includes: [], sort: 20, updated_at: null },
  { key: "bundle_essentials", name: "Essentials bundle", kind: "bundle", price_cents: 900, active: true, includes: ["website", "rsvp"], sort: 100, updated_at: null },
];

describe("overpricedBundles", () => {
  it("flags a bundle that costs more than its parts", () => {
    expect(overpricedBundles(catalog)).toEqual([]);
    expect(overpricedBundles(catalog.map((r) => (r.key === "bundle_essentials" ? { ...r, price_cents: 1100 } : r)))).toEqual(["Essentials bundle"]);
  });
});

describe("saveAddonPricing", () => {
  it("writes only changed rows and logs each change", async () => {
    const { sb, called } = mockSb({ addon_catalog: { data: catalog } });
    const r = await saveAddonPricing(sb, "a1", {
      items: [
        { key: "website", priceCents: 700, active: true },
        { key: "rsvp", priceCents: 500, active: true },
        { key: "bundle_essentials", priceCents: 900, active: true },
      ],
    });
    expect(r.ok && r.data.changed).toBe(1);
    expect(called("addon_catalog", "update")[0].args[0]).toMatchObject({ price_cents: 700, active: true, updated_by: "a1" });
    expect(called("rpc:admin_log", "rpc")[0].args[0]).toMatchObject({ p_action: "addon_price_update", p_target_id: "website" });
  });

  it("refuses a bundle priced above its add-ons", async () => {
    const { sb, called } = mockSb({ addon_catalog: { data: catalog } });
    const r = await saveAddonPricing(sb, "a1", { items: [{ key: "website", priceCents: 300, active: true }, { key: "rsvp", priceCents: 300, active: true }] });
    expect(!r.ok && r.error).toContain("Essentials bundle");
    expect(called("addon_catalog", "update")).toHaveLength(0);
  });

  it("refuses unknown keys and negative prices", async () => {
    const { sb } = mockSb({ addon_catalog: { data: catalog } });
    expect((await saveAddonPricing(sb, "a1", { items: [{ key: "nope", priceCents: 500, active: true }] })).ok).toBe(false);
    expect((await saveAddonPricing(sb, "a1", { items: [{ key: "website", priceCents: -1, active: true }] })).ok).toBe(false);
  });
});

describe("saveReferralReward", () => {
  it("updates the default pricing row", async () => {
    const { sb, called } = mockSb({ pricing_config: { data: null } });
    const r = await saveReferralReward(sb, "a1", { referralCreditCents: 2500 });
    expect(r.ok).toBe(true);
    expect(called("pricing_config", "update")[0].args[0]).toMatchObject({ referral_credit_cents: 2500 });
  });
  it("rejects out-of-range amounts", async () => {
    const { sb } = mockSb({});
    expect((await saveReferralReward(sb, "a1", { referralCreditCents: -5 })).ok).toBe(false);
    expect((await saveReferralReward(sb, "a1", { referralCreditCents: 200_000 })).ok).toBe(false);
  });
});
