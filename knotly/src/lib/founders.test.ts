import { describe, expect, it } from "vitest";
import { FounderProgramInput, fillFounderTokens, usesFounderTokens } from "./founders";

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
