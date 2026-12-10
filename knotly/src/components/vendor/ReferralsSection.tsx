// src/components/vendor/ReferralsSection.tsx — "Refer a Friend" on the vendor's Account page:
// their link and code, the vendors they referred, and what they've earned.
// Spec: vendor-referrals-verification-spec.md (part 2).
import { requireVendor } from "@/lib/vendor-session";
import { getReferralOverview, joinUrl, nextCodeChange, shareMessage, REFERRAL_CAP_PER_YEAR, REFERRAL_DAYS } from "@/lib/referrals";
import { requestSiteUrl } from "@/lib/site";
import ReferralsPanel from "@/components/vendor/ReferralsPanel";
import { referralCreditCents, usd } from "@/lib/vendor-pricing";

export default async function ReferralsSection() {
  const { sb, userId } = await requireVendor();
  const [overview, base, { data: me }, reward] = await Promise.all([
    getReferralOverview(sb),
    requestSiteUrl(),
    sb.from("vendors").select("business_name, referral_code_changed_at, profiles(created_at)").eq("id", userId).maybeSingle(),
    referralCreditCents(),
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
  const canAddCode = !o.referredBy && !!joined && joinedWithinDays(joined, 14);
  return (
    <section id="referrals" aria-labelledby="referrals-heading" className="scroll-mt-6">
      {heading}
      <p className="mt-1 text-sm text-gray-600">
        Know a great wedding vendor? When they join with your link and get verified, you both get{" "}
        <strong>{usd(reward)} in Knotly credit</strong>. They have {REFERRAL_DAYS} days to get verified; up to{" "}
        {REFERRAL_CAP_PER_YEAR} paid referrals a year.
      </p>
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
      />
    </section>
  );
}

/** Server component: "now" is the request time. */
function joinedWithinDays(joinedAt: string, days: number) {
  return Date.now() - new Date(joinedAt).getTime() < days * 86_400_000;
}
