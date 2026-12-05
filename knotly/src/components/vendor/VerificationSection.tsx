// src/components/vendor/VerificationSection.tsx — "Get Verified" on the vendor's Account page:
// the three-step checklist (owner call, a client review, business details).
// Spec: vendor-referrals-verification-spec.md.
import { requireVendor } from "@/lib/vendor-session";
import { getVerification } from "@/lib/actions/verification";
import VerificationChecklist from "@/components/vendor/VerificationChecklist";

export default async function VerificationSection() {
  const { sb } = await requireVendor();
  const [status, { data: setting }] = await Promise.all([
    getVerification(sb),
    sb.from("app_settings").select("value").eq("key", "verification_booking_url").maybeSingle(),
  ]);
  return (
    <section id="verification" aria-labelledby="verification-heading" className="scroll-mt-6">
      <h2 id="verification-heading" className="text-xl font-semibold tracking-tight">
        Get Verified
      </h2>
      <p className="mt-1 text-sm text-gray-600">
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
    </section>
  );
}
