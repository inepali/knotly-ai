// Refer a Friend (Account tab): the vendor's link and code, the vendors they referred, and what they've earned.
// Spec: vendor-referrals-verification-spec.md (part 2).
import { requireVendor } from "@/lib/vendor-session";
import { getReferralOverview, joinUrl, shareMessage, REFERRAL_CAP_PER_YEAR, REFERRAL_DAYS } from "@/lib/referrals";
import { requestSiteUrl } from "@/lib/site";
import ReferralsPanel from "@/components/vendor/ReferralsPanel";
import AccountTabs from "@/components/vendor/AccountTabs";

export const metadata = { title: "Refer a Friend · Knotly" };

export default async function ReferralsPage() {
  const { sb, userId } = await requireVendor();
  const [overview, base, { data: me }] = await Promise.all([
    getReferralOverview(sb),
    requestSiteUrl(),
    sb.from("vendors").select("business_name, profiles(created_at)").eq("id", userId).maybeSingle(),
  ]);
  if (!overview.ok) {
    return (
      <div>
        <AccountTabs current="referrals" />
        <p role="alert" className="text-red-600">
          Couldn&apos;t load your referrals. Please refresh.
        </p>
      </div>
    );
  }
  const o = overview.data;
  const url = o.code ? joinUrl(base, o.code) : null;
  // The vendor id is the profile id; vendors has no created_at of its own.
  const prof = me?.profiles as { created_at: string } | { created_at: string }[] | null | undefined;
  const joined = Array.isArray(prof) ? prof[0]?.created_at : prof?.created_at;
  const canAddCode = !o.referredBy && !!joined && Date.now() - new Date(joined).getTime() < 14 * 86_400_000;
  return (
    <div>
      <AccountTabs current="referrals" />
      <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">Refer a Friend</h1>
      <p className="mt-1 text-gray-600">
        Know a great wedding vendor? When they join with your link and get verified, you both get{" "}
        <strong>$20 in Knotly credit</strong>. They have {REFERRAL_DAYS} days to get verified; up to{" "}
        {REFERRAL_CAP_PER_YEAR} paid referrals a year.
      </p>
      <ReferralsPanel
        code={o.code}
        url={url}
        message={url ? shareMessage(me?.business_name ?? "my business", url) : null}
        invitees={o.invitees}
        earnedCents={o.earnedCents}
        paidThisYear={o.paidThisYear}
        capReached={o.capReached}
        referredBy={o.referredBy}
        canAddCode={canAddCode}
      />
      </div>
    </div>
  );
}
