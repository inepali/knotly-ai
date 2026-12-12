import { describe, it, expect, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dollars, toOfferCheck, loadOfferCheck, lowOfferLines, offerComparison, type OfferCheck } from "./direct-requests";

const check = (over: Partial<OfferCheck> = {}): OfferCheck => ({
  marketPrice: 2600,
  source: "metro",
  vendorFrom: 2400,
  warn: true,
  thresholdPct: 70,
  ...over,
});

describe("dollars", () => {
  it("formats whole dollars", () => {
    expect(dollars(2600)).toBe("$2,600");
    expect(dollars(1234.6)).toBe("$1,235");
  });
});

describe("toOfferCheck", () => {
  it("maps the RPC row", () => {
    expect(toOfferCheck({ market_price: 2600, source: "metro", vendor_from: 2400, warn: true, threshold_pct: 70 })).toEqual(check());
  });
  it("is safe with nothing or an unknown source", () => {
    expect(toOfferCheck(null)).toEqual({ marketPrice: null, source: "none", vendorFrom: null, warn: false, thresholdPct: null });
    expect(toOfferCheck({ market_price: 1, source: "weird", vendor_from: null, warn: null, threshold_pct: null }).source).toBe("none");
  });
});

describe("loadOfferCheck", () => {
  it("calls offer_check with the inputs", async () => {
    const rpc = vi.fn(async () => ({ data: [{ market_price: 2600, source: "all", vendor_from: null, warn: false, threshold_pct: 70 }], error: null }));
    const sb = { rpc } as unknown as SupabaseClient;
    const r = await loadOfferCheck(sb, { vendorId: "v1", metro: "charlotte-nc", hours: 8, offer: 2500 });
    expect(rpc).toHaveBeenCalledWith("offer_check", { p_vendor: "v1", p_metro: "charlotte-nc", p_hours: 8, p_offer: 2500 });
    expect(r?.source).toBe("all");
  });
  it("returns null on an error", async () => {
    const sb = { rpc: async () => ({ data: null, error: { message: "boom" } }) } as unknown as SupabaseClient;
    expect(await loadOfferCheck(sb, { vendorId: "v1", metro: null, hours: null, offer: 1 })).toBeNull();
  });
});

describe("lowOfferLines", () => {
  const ctx = { category: "photographer", vendorName: "Big Day Story", offer: 1500, hours: 8, metroLabel: "Charlotte" };

  it("is empty when there's no warning", () => {
    expect(lowOfferLines(check({ warn: false }), ctx)).toEqual([]);
    expect(lowOfferLines(null, ctx)).toEqual([]);
    expect(lowOfferLines(check(), { ...ctx, offer: null })).toEqual([]);
  });

  it("names the metro median and the vendor's higher start", () => {
    expect(lowOfferLines(check(), ctx)).toEqual([
      "Photographer pricing in Charlotte is usually around $2,600 for 8 hours. Offers well below that are more likely to be declined.",
      "Big Day Story's packages start at $2,400.",
    ]);
  });

  it("drops the metro for the all-metro median, and the hours when none", () => {
    expect(lowOfferLines(check({ source: "all", vendorFrom: null }), { ...ctx, hours: null })).toEqual([
      "Photographer pricing is usually around $2,600. Offers well below that are more likely to be declined.",
    ]);
  });

  it("uses only the vendor's price when that's the comparison", () => {
    expect(lowOfferLines(check({ source: "vendor", marketPrice: 2400 }), ctx)).toEqual([
      "Big Day Story's packages start at $2,400. Offers well below that are more likely to be declined.",
    ]);
  });
});

describe("offerComparison", () => {
  it("compares to the package and the market", () => {
    expect(offerComparison(2100, { name: "Gold", price: 2400 }, check())).toBe("Offer is $300 below your Gold ($2,400), 19% under the market median.");
    expect(offerComparison(2600, null, check())).toBe("about the market median.");
    expect(offerComparison(2400, { name: "Gold", price: 2400 }, check({ source: "vendor" }))).toBe("Offer matches your Gold ($2,400).");
  });
  it("says nothing without an offer", () => {
    expect(offerComparison(null, { name: "Gold", price: 2400 }, check())).toBeNull();
  });
});
