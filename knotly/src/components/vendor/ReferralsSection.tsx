// src/components/vendor/ReferralsSection.tsx — "Refer a Friend" on the vendor's Account page:
// their link and code, the vendors they referred, and what they've earned.
// Spec: vendor-referrals-verification-spec.md (part 2).
import { requireVendor } from "@/lib/vendor-session";
import { getReferralOverview, joinUrl, nextCodeChange, shareMessage, REFERRAL_CAP_PER_YEAR } from "@/lib/referrals";
import { requestSiteUrl } from "@/lib/site";
import ReferralsPanel from "@/components/vendor/ReferralsPanel";
import { referralCreditCents, usd } from "@/lib/vendor-pricing";
import { founderCardState, loadMyFounderStatus } from "@/lib/founders";
import { FounderIcon } from "@/components/listing/FounderBadge";
import { loadFlyerData } from "@/lib/flyer/load";

export default async function ReferralsSection() {
  const { sb, userId } = await requireVendor();
  const [overview, base, { data: me }, reward, founder, flyer] = await Promise.all([
    getReferralOverview(sb),
    requestSiteUrl(),
    sb.from("vendors").select("business_name, referral_code_changed_at, profiles(created_at)").eq("id", userId).maybeSingle(),
    referralCreditCents(),
    loadMyFounderStatus(sb),
    loadFlyerData(sb, userId),
  ]);
  const heading = (
    <h2 id="referrals-heading" className="text-xl font-semibold tracking-tight">
      Refer a Friend
    </h2>
  );
  if (!overview.ok) {
    return (
      <section id="referrals" aria-labelledby="referrals-heading" className="scroll-mt-6">
        {heading}
        <p role="alert" className="mt-2 text-red-600">
          Couldn&apos;t load your referrals. Please refresh.
        </p>
      </section>
    );
  }
  const o = overview.data;
  const url = o.code ? joinUrl(base, o.code) : null;
  // The vendor id is the profile id; vendors has no created_at of its own.
  const prof = me?.profiles as { created_at: string } | { created_at: string }[] | null | undefined;
  const joined = Array.isArray(prof) ? prof[0]?.created_at : prof?.created_at;
  const nextChange = nextCodeChange((me?.referral_code_changed_at as string | null | undefined) ?? null);
  const card = founderCardState(founder);
  const canAddCode = !o.referredBy && !!joined && joinedWithinDays(joined, 14);
  return (
    <section id="referrals" aria-labelledby="referrals-heading" className="scroll-mt-6">
      {heading}
      <p className="mt-1 text-sm text-gray-600">
        Know a great wedding vendor? When they join with your link and get verified, you both get{" "}
        <strong>{usd(reward)} in Knotly credit</strong>. No deadline to get verified; up to {REFERRAL_CAP_PER_YEAR} paid referrals a
        year.
      </p>
      {founder && card !== "hidden" && (
        <div className="mt-4 rounded-2xl bg-[#4CB0CA]/10 p-5 ring-1 ring-[#4CB0CA]/40">
          {card === "founder" ? (
            <>
              <p className="flex items-center gap-2 text-sm font-semibold text-[#2B6F84]">
                <FounderIcon className="size-6" />
                You&apos;re a Founder Member
              </p>
              <p className="mt-1 text-sm text-[#2B6F84]">
                {founder.bonusPaidAt
                  ? `Your ${usd(founder.bonusCents)} Founder bonus is in your balance. Thanks for bringing great vendors to Knotly.`
                  : `When ${founder.needed} vendors you refer are verified, you get a one-time ${usd(founder.bonusCents)} Founder bonus.`}
              </p>
            </>
          ) : card === "qualified" ? (
            <>
              <p className="flex items-center gap-2 text-sm font-semibold text-[#2B6F84]">
                <FounderIcon className="size-6" />
                You qualify for Founder Member
              </p>
              <p className="mt-1 text-sm text-[#2B6F84]">
                {founder.needed} vendors you referred are verified. Knotly will review your Founder Membership soon.
              </p>
            </>
          ) : (
            <p className="text-sm text-[#2B6F84]">
              <strong>Become a Founder Member.</strong> Get {founder.needed} vendors you refer verified to become one of Knotly&apos;s first Founder
              Members, with a badge next to your name for good and a one-time <strong>{usd(founder.bonusCents)} bonus</strong> on top of{" "}
              {usd(reward)} for each referral.
            </p>
          )}
          {(card === "progress" || (card === "founder" && !founder.bonusPaidAt)) && (
            <div className="mt-3 flex items-center gap-3">
              <div
                className="h-2 flex-1 overflow-hidden rounded-full bg-white ring-1 ring-[#4CB0CA]/40"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={founder.needed}
                aria-valuenow={Math.min(founder.onboarded, founder.needed)}
                aria-label="Verified referrals toward Founder Member"
              >
                <div className="h-full bg-[#4196AE]" style={{ width: `${Math.min(100, (founder.onboarded / founder.needed) * 100)}%` }} />
              </div>
              <span className="text-sm font-medium text-[#2B6F84] tabular-nums">
                {Math.min(founder.onboarded, founder.needed)} of {founder.needed} verified
              </span>
            </div>
          )}
          {card === "progress" && founder.spotsLeft !== null && (
            <p className="mt-2 text-xs text-amber-800">
              {founder.spotsLeft} spot{founder.spotsLeft === 1 ? "" : "s"} left.
            </p>
          )}
        </div>
      )}
      <ReferralsPanel
        code={o.code}
        url={url}
        message={url ? shareMessage(me?.business_name ?? "my business", url, reward) : null}
        invitees={o.invitees}
        earnedCents={o.earnedCents}
        paidThisYear={o.paidThisYear}
        capReached={o.capReached}
        referredBy={o.referredBy}
        canAddCode={canAddCode}
        nextCodeChange={nextChange ? nextChange.toISOString() : null}
        flyer={flyer}
      />
    </section>
  );
}

/** Server component: "now" is the request time. */
function joinedWithinDays(joinedAt: string, days: number) {
  return Date.now() - new Date(joinedAt).getTime() < days * 86_400_000;
}
