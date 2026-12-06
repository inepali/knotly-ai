import { describe, expect, it } from "vitest";
import { SCORE_MAX, scoreBreakdown, scoreReasons, showScore, type ScoreParts } from "./knotly-score";

const parts = (o: Partial<ScoreParts> = {}): ScoreParts => ({
  reviews: 38, review_avg: 4.8, review_count: 12, trust: 20, replies: 18, leads: 20, reply_rate: 95,
  median_reply_hours: 1.6, profile: 13, profile_checks: 5, confirmed_accounts: 3, ...o,
});

describe("knotly score display", () => {
  it("weights add up to 100", () => {
    expect(Object.values(SCORE_MAX).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("shows only from 3 client reviews", () => {
    expect(showScore(2)).toBe(false);
    expect(showScore(3)).toBe(true);
    expect(showScore(null)).toBe(false);
  });
  it("explains the score in plain words", () => {
    expect(scoreReasons(parts())).toEqual([
      "12 client reviews, averaging 4.8 ★",
      "Verified business",
      "Replied to 95% of couples in the last 90 days, usually within about 2 hours",
      "Profile 83% complete, 3 accounts confirmed by Knotly",
    ]);
  });
  it("handles a new vendor", () => {
    const r = scoreReasons(parts({ review_count: 0, review_avg: null, trust: 0, leads: 1, confirmed_accounts: 0, profile_checks: 6 }));
    expect(r).toEqual(["No client reviews yet", "Not verified yet", "Too few leads yet to rate replies", "Profile 100% complete"]);
  });
  it("says hours or days for reply time", () => {
    expect(scoreReasons(parts({ median_reply_hours: 0.4 }))[2]).toMatch(/within an hour/);
    expect(scoreReasons(parts({ median_reply_hours: 50 }))[2]).toMatch(/within about 2 days/);
  });
  it("breaks the score down for the vendor", () => {
    expect(scoreBreakdown(parts()).map((b) => b.max)).toEqual([45, 20, 20, 15]);
  });
});
