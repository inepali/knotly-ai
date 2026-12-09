// src/components/admin/VerificationAdmin.tsx — one vendor in the verification queue, with the admin
// actions (call done, approve / ask for changes, revoke), and the booking-page setting.
"use client";
import { useState } from "react";
import clsx from "clsx";
import { fieldClasses, panelClasses } from "@/components/ui/fields";
import { useAction } from "@/components/dashboard/useAction";
import { platformLabel } from "@/lib/social-links";
import {
  setSocialLinkStatusAction,
  markCallDoneAction,
  reviewIdentityAction,
  revokeVerificationAction,
  setBookingUrlAction,
} from "@/app/admin/actions";

export type QueueRow = {
  vendor_id: string;
  business_name: string;
  owner_email: string | null;
  slug: string | null;
  call_status: "not_started" | "booked" | "done";
  call_booked_at: string | null;
  call_done_at: string | null;
  call_notes: string | null;
  call_spoke_with: string | null;
  has_client_review: boolean;
  identity_kind: string | null;
  identity_status: string;
  identity_note: string | null;
  legal_name: string | null;
  address_line1: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  ein_last4: string | null;
  submitted_at: string | null;
  verified_at: string | null;
  /** Phased launch: false = based outside NC/SC (coverage reaches in). Verify their Carolinas work. */
  in_launch_area?: boolean | null;
  home_city_label?: string | null;
  reach_miles?: number | null;
  /** Locked post leads + held page leads that wait for this vendor's verification. */
  waiting_leads?: number | null;
};

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");

function Check({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return (
    <li className="flex gap-2">
      <span aria-hidden className={ok ? "text-emerald-600" : "text-gray-300"}>{ok ? "✔" : "○"}</span>
      <span>
        <span className={clsx(ok ? "text-gray-900" : "text-gray-600")}>{label}</span>
        {detail && <span className="text-gray-500"> · {detail}</span>}
      </span>
    </li>
  );
}

export type AdminSocialLink = { id: string; platform: string; url: string | null; handle: string | null; label: string | null; status: string };

export default function VerificationAdminCard({
  row: r,
  docUrl,
  links = [],
  assignee,
}: {
  row: QueueRow;
  docUrl: string | null;
  /** Take it / Assign to for the business-document review (admin-dashboard-spec.md §1a). */
  assignee?: React.ReactNode;
  /** The vendor's social links, to confirm on the owner call (vendor-social-links-knotly-score-spec.md). */
  links?: AdminSocialLink[];
}) {
  const act = useAction();
  const [spokeWith, setSpokeWith] = useState("");
  const [notes, setNotes] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [mode, setMode] = useState<"" | "call" | "reject" | "revoke">("");

  return (
    <li className={`${panelClasses} space-y-3 p-5 text-sm`}>
      {assignee && r.identity_status === "in_review" && (
        <div className="flex items-center justify-end gap-2 text-xs text-gray-500">Document review: {assignee}</div>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold text-gray-900">
          {r.business_name} <span className="font-normal text-gray-500">· {r.owner_email}</span>
        </p>
        {r.verified_at ? (
          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900">Verified {day(r.verified_at)}</span>
        ) : (
          <span className="text-xs text-gray-500">Updated {day(r.submitted_at ?? r.call_booked_at)}</span>
        )}
      </div>

      {r.in_launch_area === false && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
          <span className="mr-2 rounded-full bg-amber-200 px-2 py-0.5 text-xs font-semibold">Outside NC/SC</span>
          Based in {r.home_city_label ?? "another state"}, covers {r.reach_miles ?? "?"} mi.
          {r.waiting_leads ? ` ${r.waiting_leads} lead${r.waiting_leads === 1 ? "" : "s"} waiting.` : ""} On the owner call, confirm
          recent weddings in North or South Carolina (venues, dates). Until Verified they&apos;re unlisted and can&apos;t answer
          couples.
        </p>
      )}

      <ul className="space-y-1">
        <Check
          ok={r.call_status === "done"}
          label="Owner call"
          detail={
            r.call_status === "done"
              ? `with ${r.call_spoke_with} on ${day(r.call_done_at)}${r.call_notes ? ` (${r.call_notes})` : ""}`
              : r.call_status === "booked"
                ? `vendor says booked ${day(r.call_booked_at)}`
                : "not booked"
          }
        />
        <Check ok={r.has_client_review} label="Client review" detail={r.has_client_review ? undefined : "none yet"} />
        <Check
          ok={r.identity_status === "approved"}
          label="Business"
          detail={
            r.legal_name
              ? `${r.legal_name} · EIN ••${r.ein_last4} · ${r.address_line1}, ${r.address_city}, ${r.address_state} ${r.address_zip} · ${r.identity_status.replace("_", " ")}`
              : "not submitted"
          }
        />
      </ul>
      {r.identity_note && <p className="text-xs text-red-800">Note to vendor: {r.identity_note}</p>}

      <div className="flex flex-wrap gap-2">
        {docUrl && (
          <a href={docUrl} target="_blank" rel="noreferrer" className="rounded-lg border border-gray-300 px-3 py-1.5 hover:border-gray-400">
            Open EIN document ↗
          </a>
        )}
        {r.call_status !== "done" && (
          <button type="button" onClick={() => setMode("call")} className="rounded-lg border border-gray-300 px-3 py-1.5 hover:border-gray-400">
            Mark call done
          </button>
        )}
        {(r.identity_status === "in_review" || r.identity_status === "needs_attention") && (
          <>
            <button
              type="button"
              disabled={act.pending}
              onClick={() => act.run(() => reviewIdentityAction({ vendorId: r.vendor_id, approve: true }), undefined, "Business approved.")}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Approve business
            </button>
            <button type="button" onClick={() => setMode("reject")} className="rounded-lg border border-gray-300 px-3 py-1.5 hover:border-gray-400">
              Ask for changes
            </button>
          </>
        )}
        {r.verified_at && (
          <button type="button" onClick={() => setMode("revoke")} className="rounded-lg border border-red-300 px-3 py-1.5 text-red-700 hover:border-red-400">
            Revoke
          </button>
        )}
      </div>

      {links.length > 0 && (
        <div className="rounded-lg bg-gray-50 p-3">
          <p className="font-medium text-gray-900">Social accounts</p>
          <p className="text-xs text-gray-600">On the owner call, check each one belongs to this business, then confirm it. Couples see confirmed ones as &quot;Connected ✓&quot; (no links).</p>
          <ul className="mt-2 space-y-1">
            {links.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 break-all">
                  <span className="font-medium">{platformLabel(l.platform)}</span>{" "}
                  {l.url ? (
                    <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="text-cyan-700 underline">
                      {l.handle ?? l.url}
                    </a>
                  ) : (
                    <span className="text-gray-600">{l.label}</span>
                  )}
                </span>
                <button
                  type="button"
                  disabled={act.pending}
                  onClick={() =>
                    act.run(
                      () => setSocialLinkStatusAction({ linkId: l.id, confirmed: l.status !== "confirmed" }),
                      undefined,
                      l.status === "confirmed" ? "Unconfirmed." : "Confirmed."
                    )
                  }
                  className={clsx(
                    "rounded-lg px-2 py-1 text-xs font-medium disabled:opacity-50",
                    l.status === "confirmed" ? "bg-emerald-100 text-emerald-900" : "border border-gray-300 text-gray-700"
                  )}
                >
                  {l.status === "confirmed" ? "Confirmed ✓ (undo)" : "Confirm"}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {mode === "call" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(() => markCallDoneAction({ vendorId: r.vendor_id, spokeWith, notes }), () => setMode(""), "Call marked done.");
          }}
        >
          <input className={fieldClasses} required minLength={2} maxLength={120} placeholder="Who you spoke with (owner's name)" value={spokeWith} onChange={(e) => setSpokeWith(e.target.value)} />
          <textarea className={fieldClasses} rows={2} maxLength={2000} placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
          <button disabled={act.pending} className="rounded-lg bg-cyan-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50">Save</button>
        </form>
      )}
      {mode === "reject" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(() => reviewIdentityAction({ vendorId: r.vendor_id, approve: false, note }), () => setMode(""), "Sent back to the vendor.");
          }}
        >
          <textarea className={fieldClasses} required rows={2} maxLength={1000} placeholder="What should the vendor fix? (they'll see this)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button disabled={act.pending} className="rounded-lg bg-cyan-700 px-3 py-1.5 font-semibold text-white disabled:opacity-50">Send</button>
        </form>
      )}
      {mode === "revoke" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(() => revokeVerificationAction({ vendorId: r.vendor_id, reason }), () => setMode(""), "Verification revoked.");
          }}
        >
          <textarea className={fieldClasses} required minLength={3} rows={2} maxLength={1000} placeholder="Reason (the vendor sees it)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button disabled={act.pending} className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50">Revoke verification</button>
        </form>
      )}
      {act.error && <p role="alert" className="text-red-600">{act.error}</p>}
      {act.notice && <p role="status" className="text-emerald-700">{act.notice}</p>}
    </li>
  );
}

export function BookingUrlForm({ current }: { current: string }) {
  const act = useAction();
  const [url, setUrl] = useState(current);
  return (
    <form
      className="mt-2 flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        act.run(() => setBookingUrlAction(url), undefined, "Saved.");
      }}
    >
      <input className={`${fieldClasses} min-w-0 flex-1`} type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://calendar.app.google/…" />
      <button disabled={act.pending || url === current} className="rounded-lg bg-cyan-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
        Save
      </button>
      {act.error && <p role="alert" className="w-full text-sm text-red-600">{act.error}</p>}
      {act.notice && <p role="status" className="w-full text-sm text-emerald-700">{act.notice}</p>}
    </form>
  );
}
