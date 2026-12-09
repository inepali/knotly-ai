// Admin: vendor verification queue (vendor-referrals-verification-spec.md). Owner calls, business
// details against the uploaded EIN letter, and revoking. Documents open through 10-minute links.
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { signedUrls } from "@/lib/storage";
import { panelClasses } from "@/components/ui/fields";
import Assignee from "@/components/admin/dashboard/Assignee";
import { loadAssignments, loadTeam } from "@/lib/admin/data";
import VerificationAdminCard, { BookingUrlForm, type AdminSocialLink, type QueueRow } from "@/components/admin/VerificationAdmin";

export const metadata = { title: "Vendor verification · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function VerificationsPage() {
  const { userId } = await requireAdmin();
  const [{ data, error }, { data: setting }] = await Promise.all([
    supabaseAdmin.rpc("admin_verification_queue", { p_admin: userId }),
    supabaseAdmin.from("app_settings").select("value").eq("key", "verification_booking_url").maybeSingle(),
  ]);
  const rows = (data ?? []) as (QueueRow & { ein_doc_path: string | null })[];
  const { data: linkRows } = rows.length
    ? await supabaseAdmin
        .from("vendor_social_links")
        .select("id, vendor_id, platform, url, handle, label, status")
        .in("vendor_id", rows.map((r) => r.vendor_id))
        .order("created_at")
    : { data: [] };
  const linksOf = (vendorId: string) =>
    ((linkRows ?? []) as (AdminSocialLink & { vendor_id: string })[]).filter((l) => l.vendor_id === vendorId);
  const [team, assigned] = await Promise.all([loadTeam(userId), loadAssignments(["identity_review"])]);
  const options = team.map((t) => ({ id: t.id, name: t.full_name || t.email || "Admin", owner: t.admin_level === "owner" }));
  const reviewer = (vendorId: string) => assigned.find((a) => a.target_id === vendorId)?.admin_id ?? null;
  const assigneeOf = (vendorId: string) => (
    <Assignee type="identity_review" id={vendorId} assigneeId={reviewer(vendorId)} team={options} meId={userId} />
  );
  const docs = await signedUrls("verification", rows.map((r) => r.ein_doc_path).filter((p): p is string => !!p), 600);

  const open = rows.filter((r) => !r.verified_at);
  const done = rows.filter((r) => r.verified_at);
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Vendor verification</h1>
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
            <VerificationAdminCard
              key={r.vendor_id}
              row={r}
              links={linksOf(r.vendor_id)}
              docUrl={r.ein_doc_path ? (docs.get(r.ein_doc_path) ?? null) : null}
              assignee={assigneeOf(r.vendor_id)}
            />
          ))}
        </ul>
      )}

      <h2 className="mt-10 text-lg font-semibold">Verified ({done.length})</h2>
      <ul className="mt-3 space-y-4">
        {done.map((r) => (
          <VerificationAdminCard key={r.vendor_id} row={r} links={linksOf(r.vendor_id)} docUrl={r.ein_doc_path ? (docs.get(r.ein_doc_path) ?? null) : null} />
        ))}
      </ul>
    </div>
  );
}
