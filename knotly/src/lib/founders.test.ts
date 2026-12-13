import { describe, expect, it } from "vitest";
import { FounderProgramInput, GrantFounderInput, fillFounderTokens, founderCardState, founderReviews, usesFounderTokens, type FounderFacts, type FounderStatus } from "./founders";
import { founderReviewsCard, needCards } from "./admin/needs";

describe("founder promo tokens", () => {
  it("spots and fills both tokens", () => {
    expect(usesFounderTokens("x", null, "{founder_limit} spots")).toBe(true);
    expect(usesFounderTokens("x", null, undefined)).toBe(false);
    expect(fillFounderTokens("{founder_spots_left}/{founder_limit} · {founder_spots_left}", { limit: 100, taken: 1, left: 99 })).toBe("99/100 · 99");
    expect(fillFounderTokens(null, { limit: 100, taken: 1, left: 99 })).toBeNull();
  });
});

describe("FounderProgramInput", () => {
  it("accepts the defaults and rejects bad values", () => {
    expect(FounderProgramInput.safeParse({ limit: 100, bonusCents: 4000, bonusReferrals: 3 }).success).toBe(true);
    expect(FounderProgramInput.safeParse({ limit: -1, bonusCents: 4000, bonusReferrals: 3 }).success).toBe(false);
    expect(FounderProgramInput.safeParse({ limit: 100, bonusCents: 4000, bonusReferrals: 0 }).success).toBe(false);
    expect(FounderProgramInput.safeParse({ limit: 100, bonusCents: 200_000, bonusReferrals: 3 }).success).toBe(false);
  });
});

const status = (o: Partial<FounderStatus> = {}): FounderStatus => ({
  isFounder: false, onboarded: 0, needed: 3, bonusCents: 4000, bonusPaidAt: null, spotsLeft: 98, ...o,
});

describe("founderCardState (Refer a Friend)", () => {
  it("shows progress, then qualified, then founder", () => {
    expect(founderCardState(status({ onboarded: 2 }))).toBe("progress");
    expect(founderCardState(status({ onboarded: 3 }))).toBe("qualified");
    expect(founderCardState(status({ isFounder: true, spotsLeft: 0 }))).toBe("founder");
  });
  it("hides the card for non-founders when no spots are left or it can't be read", () => {
    expect(founderCardState(status({ spotsLeft: 0, onboarded: 3 }))).toBe("hidden");
    expect(founderCardState(status({ spotsLeft: null }))).toBe("hidden");
    expect(founderCardState(null)).toBe("hidden");
  });
});

const fact = (o: Partial<FounderFacts>): FounderFacts => ({
  vendorId: "v", founderAt: null, grantedBy: null, verifiedReferrals: 3, qualifiedAt: null, eligible: true, ...o,
});

describe("founderReviews (admin Needs you)", () => {
  it("counts eligible vendors, oldest qualified first", () => {
    const r = founderReviews(
      [fact({ vendorId: "a", qualifiedAt: "2026-12-10T00:00:00Z" }), fact({ vendorId: "b", qualifiedAt: "2026-12-01T00:00:00Z" }), fact({ vendorId: "c", eligible: false })],
      10
    );
    expect(r).toEqual({ total: 2, oldestAt: "2026-12-01T00:00:00Z" });
  });
  it("is empty when no spots are left", () => {
    expect(founderReviews([fact({})], 0).total).toBe(0);
  });
  it("becomes a card that turns red after a week and hides at 0", () => {
    const now = new Date("2026-12-13T12:00:00Z");
    expect(needCards([], { total: 0, unassigned: 0, mine: 0, oldestAt: null, red: false }, [founderReviewsCard({ total: 0, oldestAt: null }, now)])).toEqual([]);
    const [card] = needCards([], { total: 0, unassigned: 0, mine: 0, oldestAt: null, red: false }, [founderReviewsCard({ total: 2, oldestAt: "2026-12-01T00:00:00Z" }, now)]);
    expect(card).toMatchObject({ key: "founder_reviews", total: 2, red: true, href: "/admin/vendors?filter=founder_eligible" });
  });
});

describe("GrantFounderInput", () => {
  it("needs a vendor id and a reason", () => {
    expect(GrantFounderInput.safeParse({ vendorId: "00000000-0000-4000-8000-000000000001", reason: "Great vendor" }).success).toBe(true);
    expect(GrantFounderInput.safeParse({ vendorId: "00000000-0000-4000-8000-000000000001", reason: " a " }).success).toBe(false);
    expect(GrantFounderInput.safeParse({ vendorId: "nope", reason: "Great vendor" }).success).toBe(false);
  });
});
