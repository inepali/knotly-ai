// src/components/admin/dashboard/OwnerControls.tsx — approvals, team and nudge templates
// (owner-only screens) plus each admin's digest switch.
"use client";
import { useState } from "react";
import { useAction } from "@/components/dashboard/useAction";
import {
  addAdminAction,
  decideApprovalAction,
  saveNudgeTemplateAction,
  setAdminLevelAction,
  setDigestOptOutAction,
} from "@/app/admin/dashboard-actions";
import { fieldClasses } from "@/components/ui/fields";

const primary = "rounded-lg bg-gray-800 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40";
const btn = "rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40";

export function ApprovalDecision({ requestId }: { requestId: string }) {
  const act = useAction();
  const [note, setNote] = useState("");
  const [done, setDone] = useState("");
  if (done) return <p className="text-sm text-emerald-700">✓ {done}</p>;
  return (
    <div className="space-y-2">
      <input placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className={fieldClasses} />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={act.pending}
          className={primary}
          onClick={() => act.run(() => decideApprovalAction(requestId, true, note), () => setDone("Approved and done."))}
        >
          Approve
        </button>
        <button
          type="button"
          disabled={act.pending}
          className={btn}
          onClick={() => act.run(() => decideApprovalAction(requestId, false, note), () => setDone("Rejected."))}
        >
          Reject
        </button>
      </div>
      {act.error && <p role="alert" className="text-sm text-red-700">{act.error}</p>}
    </div>
  );
}

export function AddAdminForm() {
  const act = useAction();
  const [email, setEmail] = useState("");
  const [level, setLevel] = useState("admin");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        act.run(() => addAdminAction(email, level), () => setEmail(""), "Added. They see the admin dashboard next time they sign in.");
      }}
    >
      <div className="flex flex-wrap gap-2">
        <input type="email" required placeholder="their@email.com" value={email} onChange={(e) => setEmail(e.target.value)} className={`${fieldClasses} max-w-xs`} />
        <select value={level} onChange={(e) => setLevel(e.target.value)} className={`${fieldClasses} w-auto`}>
          <option value="admin">Admin</option>
          <option value="owner">Owner</option>
        </select>
        <button disabled={act.pending} className={primary}>
          Add to team
        </button>
      </div>
      <p className="text-xs text-gray-500">
        They sign up on Knotly first with this email (any role), and don&apos;t set up a business or wedding. A working vendor or couple account can&apos;t become an admin.
      </p>
      {act.error && <p role="alert" className="text-sm text-red-700">{act.error}</p>}
      {act.notice && <p className="text-sm text-emerald-700">✓ {act.notice}</p>}
    </form>
  );
}

export function AdminLevelControl({ targetId, level, name }: { targetId: string; level: "admin" | "owner"; name: string }) {
  const act = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label={`Level for ${name}`}
        defaultValue={level}
        disabled={act.pending}
        onChange={(e) => act.run(() => setAdminLevelAction(targetId, e.target.value as "admin" | "owner"), undefined, "Saved.")}
        className="rounded-md border border-gray-200 py-1 pr-7 pl-2 text-sm"
      >
        <option value="admin">Admin</option>
        <option value="owner">Owner</option>
      </select>
      <button
        type="button"
        disabled={act.pending}
        className="text-sm text-red-700 hover:underline"
        onClick={() => {
          if (!window.confirm(`Remove ${name} from the admin team? Their account stays, without admin access.`)) return;
          act.run(() => setAdminLevelAction(targetId, "removed"), undefined, "Removed.");
        }}
      >
        Remove
      </button>
      {act.error && <span role="alert" className="text-sm text-red-700">{act.error}</span>}
      {act.notice && <span className="text-sm text-emerald-700">✓ {act.notice}</span>}
    </div>
  );
}

export function DigestToggle({ optedOut }: { optedOut: boolean }) {
  const act = useAction();
  const [off, setOff] = useState(optedOut);
  return (
    <label className="flex items-center gap-2 text-sm text-gray-700">
      <input
        type="checkbox"
        checked={!off}
        disabled={act.pending}
        onChange={(e) => {
          const next = !e.target.checked;
          act.run(() => setDigestOptOutAction(next), () => setOff(next));
        }}
      />
      Email me the 8:30 AM daily digest
      {act.error && <span role="alert" className="text-red-700">{act.error}</span>}
    </label>
  );
}

export function NudgeTemplateForm({
  step,
  subject,
  body,
  cta,
  edited,
}: {
  step: string;
  subject: string;
  body: string;
  cta: string;
  edited: boolean;
}) {
  const act = useAction();
  const [s, setS] = useState(subject);
  const [b, setB] = useState(body);
  const [c, setC] = useState(cta);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        act.run(() => saveNudgeTemplateAction(step, { subject: s, body: b, cta: c }), undefined, "Saved.");
      }}
    >
      <input value={s} onChange={(e) => setS(e.target.value)} className={fieldClasses} aria-label="Subject" />
      <textarea value={b} onChange={(e) => setB(e.target.value)} rows={4} className={fieldClasses} aria-label="Message" />
      <input value={c} onChange={(e) => setC(e.target.value)} className={`${fieldClasses} max-w-xs`} aria-label="Button label" />
      <div className="flex gap-2">
        <button disabled={act.pending} className={primary}>
          Save
        </button>
        {edited && (
          <button
            type="button"
            disabled={act.pending}
            className={btn}
            onClick={() => act.run(() => saveNudgeTemplateAction(step, null), undefined, "Back to the default. Reload to see it.")}
          >
            Reset to default
          </button>
        )}
      </div>
      {act.error && <p role="alert" className="text-sm text-red-700">{act.error}</p>}
      {act.notice && <p className="text-sm text-emerald-700">✓ {act.notice}</p>}
    </form>
  );
}
