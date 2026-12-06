// src/lib/knotly-score.ts — showing the Knotly Score (vendor-social-links-knotly-score-spec.md).
// The number is computed in the database (refresh_vendor_score) from Knotly's own data only:
// client reviews, verification, replies to leads, profile completeness and confirmed accounts.
// Follower counts and Google ratings are never part of it.

/** No score until a vendor has this many client reviews ("New on Knotly" until then). */
export const MIN_SCORE_REVIEWS = 3;

export type ScoreParts = {
  reviews: number; // of 45
  review_avg: number | null;
  review_count: number;
  trust: number; // of 20
  replies: number; // of 20
  leads: number;
  reply_rate: number | null; // %
  median_reply_hours: number | null;
  profile: number; // of 15
  profile_checks: number; // of 6
  confirmed_accounts: number;
};

export const SCORE_MAX = { reviews: 45, trust: 20, replies: 20, profile: 15 } as const;

export function showScore(reviewCount: number | null | undefined) {
  return (reviewCount ?? 0) >= MIN_SCORE_REVIEWS;
}

function replyTime(h: number) {
  if (h < 1) return "within an hour";
  if (h < 24) return `within about ${Math.round(h)} hour${Math.round(h) === 1 ? "" : "s"}`;
  const d = Math.round(h / 24);
  return `within about ${d} day${d === 1 ? "" : "s"}`;
}

/** Plain-language lines for couples: what the score is based on. */
export function scoreReasons(p: ScoreParts): string[] {
  const lines: string[] = [];
  lines.push(
    p.review_count > 0
      ? `${p.review_count} client review${p.review_count === 1 ? "" : "s"}${p.review_avg != null ? `, averaging ${Number(p.review_avg).toFixed(1)} ★` : ""}`
      : "No client reviews yet"
  );
  lines.push(p.trust >= 20 ? "Verified business" : p.trust > 0 ? "Owner call with Knotly done" : "Not verified yet");
  if (p.leads >= 5) {
    lines.push(
      `Replied to ${p.reply_rate ?? 0}% of couples in the last 90 days${p.median_reply_hours != null ? `, usually ${replyTime(Number(p.median_reply_hours))}` : ""}`
    );
  } else {
    lines.push("Too few leads yet to rate replies");
  }
  lines.push(
    `Profile ${Math.round((100 * p.profile_checks) / 6)}% complete` +
      (p.confirmed_accounts > 0 ? `, ${p.confirmed_accounts} account${p.confirmed_accounts === 1 ? "" : "s"} confirmed by Knotly` : "")
  );
  return lines;
}

/** For the vendor's own dashboard: each part, its points, and how to raise it. */
export function scoreBreakdown(p: ScoreParts) {
  return [
    { label: "Client reviews", points: p.reviews, max: SCORE_MAX.reviews, tip: "Ask past clients for reviews (Business → Reviews)." },
    { label: "Trust", points: p.trust, max: SCORE_MAX.trust, tip: "Get Verified (Account → Get Verified)." },
    { label: "Replies to couples", points: p.replies, max: SCORE_MAX.replies, tip: "Answer leads quickly; your assistant can help." },
    { label: "Profile", points: p.profile, max: SCORE_MAX.profile, tip: "Finish your profile and add your social accounts." },
  ];
}
