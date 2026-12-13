// src/lib/flyer/copy.ts — the referral flyer's words (vendor-referral-flyer-spec.md §2), shared by
// the dialog's preview and the PDF so they always match. Client-safe, no imports.

export const FLYER_EYEBROW = "For wedding vendors";
export const FLYER_HEADLINE = "Let the right couples find you.";
export const FLYER_SUBHEAD =
  "Couples post their wedding once. Knotly sends it to vendors in the categories they need, so you quote on real, date-matched leads.";
export const FLYER_BENEFITS: readonly { icon: "calendar" | "agent" | "shield"; title: string; text: string }[] = [
  { icon: "calendar", title: "Leads that fit.", text: "Only couples who need your category, with date and details up front." },
  { icon: "agent", title: "An agent that works like you.", text: "Answers inquiries, sends contracts, books calls and follows up." },
  { icon: "shield", title: "Verified and upfront.", text: "A Verified badge and clear packages couples trust." },
];
// lucide-style icons (calendar-check, bot, shield-check) as absolute 24×24 paths using only M, L, C
// and Z, so the same strings draw in the PDF and as SVG `d` in the preview.
const rectPath = (x: number, y: number, w: number, h: number) => `M ${x} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x} ${y + h} Z`;
export const FLYER_ICONS: Record<(typeof FLYER_BENEFITS)[number]["icon"], string[]> = {
  calendar: [rectPath(3, 4, 18, 18), "M 16 2 L 16 6", "M 8 2 L 8 6", "M 3 10 L 21 10", "M 9 16 L 11 18 L 15 14"],
  agent: ["M 12 8 L 12 4 L 8 4", rectPath(4, 8, 16, 12), "M 2 14 L 4 14", "M 20 14 L 22 14", "M 15 13 L 15 15", "M 9 13 L 9 15"],
  shield: ["M 12 22 C 12 22 20 18 20 12 L 20 5 L 12 2 L 4 5 L 4 12 C 4 18 12 22 12 22 Z", "M 9 12 L 11 14 L 15 10"],
};

export const FLYER_CTA = "Scan to join Knotly";
/** Used when app_settings has no flyer_launch_line. */
export const FLYER_DEFAULT_LAUNCH_LINE = "Now launching in Charlotte & the Carolinas";

/** The link as printed: no https://, no www. (knotly.net redirects to www). */
export function flyerDisplayUrl(url: string) {
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "");
}

/** "Referred by Sanjay · Big Day Story Photography", or just the business when there's no name. */
export function flyerReferredLine(fullName: string | null | undefined, business: string) {
  const first = (fullName ?? "").trim().split(/\s+/)[0] ?? "";
  return first ? `Referred by ${first} · ${business}` : `Referred by ${business}`;
}

/** The reward line, with the amount from Admin → Pricing; never a guessed number. */
export function flyerRewardLine(rewardCents: number | null | undefined, code: string) {
  if (typeof rewardCents !== "number" || rewardCents <= 0)
    return `Free to join. Get extra credit with code ${code} once you're verified.`;
  const dollars = rewardCents / 100;
  const amount = Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`;
  return `Free to join. Get ${amount} in credit with code ${code} once you're verified.`;
}

/** The PDF's file name. */
export const flyerFileName = (code: string) => `knotly-referral-flyer-${code}.pdf`;
