// Get Verified (Account tab): the vendor's three-step checklist (owner call, a client review, business details).
// Spec: vendor-referrals-verification-spec.md.
import { requireVendor } from "@/lib/vendor-session";
import { getVerification } from "@/lib/actions/verification";
import VerificationChecklist from "@/components/vendor/VerificationChecklist";
import AccountTabs from "@/components/vendor/AccountTabs";

export const metadata = { title: "Get Verified · Knotly" };

export default async function VerificationPage() {
  const { sb } = await requireVendor();
  const [status, { data: setting }] = await Promise.all([
    getVerification(sb),
    sb.from("app_settings").select("value").eq("key", "verification_booking_url").maybeSingle(),
  ]);
  return (
    <div>
      <AccountTabs current="verification" />
      <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight">Get Verified</h1>
      <p className="mt-1 text-gray-600">
        Verified vendors show a <strong>Verified business</strong> badge on their Knotly page, so couples know they&apos;re
        real. It takes three steps. Everything else on Knotly works the same whether you&apos;re verified or not.
      </p>
      {status.ok ? (
        <VerificationChecklist status={status.data} bookingUrl={setting?.value ?? null} />
      ) : (
        <p role="alert" className="mt-6 text-red-600">
          Couldn&apos;t load your verification. Please refresh.
        </p>
      )}
      </div>
    </div>
  );
}
