// src/components/admin/dashboard/NudgeControls.tsx — send onboarding nudges (from Knotly, A8).
// One vendor (with an optional one-off edit) or a bulk send to a stuck list (up to 50).
// Caps (1 per 5 days, 4 before Activated, unsubscribed) are enforced in the database.
"use client";
import { useState } from "react";
import { useAction } from "@/components/dashboard/useAction";
import { sendNudgesAction } from "@/app/admin/dashboard-actions";
import { fieldClasses } from "@/components/ui/fields";

const summary = (r: { ok: boolean; data?: { sent: number; skipped: number; reasons: string[] } }) =>
  r.ok && r.data
    ? `Sent ${r.data.sent}.${r.data.skipped ? ` Skipped ${r.data.skipped}: ${r.data.reasons.join("; ")}` : ""}`
    : "";

export function NudgeButton({
  vendorId,
  stepLabel,
  subject,
  body,
  disabledReason,
}: {
  vendorId: string;
  stepLabel: string;
  subject: string;
  body: string;
  disabledReason?: string;
}) {
  const act = useAction();
  const [open, setOpen] = useState(false);
  const [s, setS] = useState(subject);
  const [b, setB] = useState(body);
  if (disabledReason) return <p className="text-xs text-gray-500">Nudge: {disabledReason}</p>;
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
      >
        Send nudge · {stepLabel}
      </button>
      {open && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(
              () => sendNudgesAction({ vendorIds: [vendorId], subject: s, body: b }),
              () => setOpen(false),
              summary
            );
          }}
        >
          <p className="text-xs text-gray-500">From Knotly &lt;team@knotly.net&gt;, signed &quot;— The Knotly team&quot;. Placeholders fill in when sent.</p>
          <input value={s} onChange={(e) => setS(e.target.value)} className={fieldClasses} aria-label="Subject" />
          <textarea value={b} onChange={(e) => setB(e.target.value)} rows={5} className={fieldClasses} aria-label="Message" />
          <button disabled={act.pending} className="rounded-lg bg-gray-800 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
            Send
          </button>
        </form>
      )}
      {act.error && <p role="alert" className="text-sm text-red-700">{act.error}</p>}
      {act.notice && <p className="text-sm text-emerald-700">{act.notice}</p>}
    </div>
  );
}

/** Checkbox list + "Nudge selected". Each vendor gets the template for the step they're stuck at. */
export function BulkNudge({
  rows,
  children,
}: {
  rows: { id: string; label: string; content: React.ReactNode }[];
  children?: React.ReactNode;
}) {
  const act = useAction();
  const [picked, setPicked] = useState<string[]>([]);
  const all = rows.slice(0, 50).map((r) => r.id);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(0, 50)));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" className="text-cyan-700 hover:underline" onClick={() => setPicked(picked.length ? [] : all)}>
          {picked.length ? "Clear" : `Select ${all.length === rows.length ? "all" : "first 50"}`}
        </button>
        <button
          type="button"
          disabled={!picked.length || act.pending}
          onClick={() => {
            if (!window.confirm(`Email ${picked.length} vendor${picked.length === 1 ? "" : "s"} from Knotly?`)) return;
            act.run(() => sendNudgesAction({ vendorIds: picked }), () => setPicked([]), summary);
          }}
          className="rounded-lg bg-gray-800 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
        >
          Nudge selected ({picked.length})
        </button>
        {children}
      </div>
      {act.error && <p role="alert" className="mb-2 text-sm text-red-700">{act.error}</p>}
      {act.notice && <p className="mb-2 text-sm text-emerald-700">{act.notice}</p>}
      <ul className="divide-y divide-gray-100">
        {rows.map((r) => (
          <li key={r.id} className="flex items-start gap-3 py-3 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              aria-label={`Select ${r.label}`}
              checked={picked.includes(r.id)}
              onChange={() => toggle(r.id)}
            />
            <div className="min-w-0 flex-1">{r.content}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}
