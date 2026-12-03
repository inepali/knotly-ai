// Admin: vendor verification queue (vendor-referrals-verification-spec.md). Owner calls, business
// details against the uploaded EIN letter, and revoking. Documents open through 10-minute links.
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { signedUrls } from "@/lib/storage";
import { panelClasses } from "@/components/ui/fields";
import VerificationAdminCard, { BookingUrlForm, type QueueRow } from "@/components/admin/VerificationAdmin";

export const metadata = { title: "Vendor verification · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function VerificationsPage() {
  const { userId } = await requireAdmin();
  const [{ data, error }, { data: setting }] = await Promise.all([
    supabaseAdmin.rpc("admin_verification_queue", { p_admin: userId }),
    supabaseAdmin.from("app_settings").select("value").eq("key", "verification_booking_url").maybeSingle(),
  ]);
  const rows = (data ?? []) as (QueueRow & { ein_doc_path: string | null })[];
  const docs = await signedUrls("verification", rows.map((r) => r.ein_doc_path).filter((p): p is string => !!p), 600);

  const open = rows.filter((r) => !r.verified_at);
  const done = rows.filter((r) => r.verified_at);
  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Vendor verification</h1>
      <p className="mt-1 text-sm text-gray-600">
        Verified = owner call done + a review written by a client + business details approved.
      </p>
      <section className={`${panelClasses} mt-6 p-5`}>
        <h2 className="font-semibold">Owner call booking page</h2>
        <BookingUrlForm current={setting?.value ?? ""} />
      </section>
      {error && <p role="alert" className="mt-6 text-red-600">{error.message}</p>}

      <h2 className="mt-8 text-lg font-semibold">In progress ({open.length})</h2>
      {open.length === 0 ? (
        <p className="mt-2 text-sm text-gray-500">No vendors waiting.</p>
      ) : (
        <ul className="mt-3 space-y-4">
          {open.map((r) => (
            <VerificationAdminCard key={r.vendor_id} row={r} docUrl={r.ein_doc_path ? (docs.get(r.ein_doc_path) ?? null) : null} />
          ))}
        </ul>
      )}

      <h2 className="mt-10 text-lg font-semibold">Verified ({done.length})</h2>
      <ul className="mt-3 space-y-4">
        {done.map((r) => (
          <VerificationAdminCard key={r.vendor_id} row={r} docUrl={r.ein_doc_path ? (docs.get(r.ein_doc_path) ?? null) : null} />
        ))}
      </ul>
    </main>
  );
}
