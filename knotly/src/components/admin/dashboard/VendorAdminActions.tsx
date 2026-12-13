// src/components/admin/dashboard/VendorAdminActions.tsx — actions on the vendor 360 page
// (admin-dashboard-spec.md §8). Each needs a reason and is logged. Owner-only ones (§1a) show
// "Request owner approval" for admins instead of disappearing.
"use client";
import { useEffect, useRef, useState } from "react";
import { useAction } from "@/components/dashboard/useAction";
import {
  addNoteAction,
  grantFounderAction,
  ownerRevokeAction,
  requestApprovalAction,
  setTestVendorAction,
  walletAdjustAction,
} from "@/app/admin/dashboard-actions";
import { fieldClasses, buttonClasses } from "@/components/ui/fields";
import { FounderIcon } from "@/components/listing/FounderBadge";

const LIMIT_CENTS = 2000;
const btn = buttonClasses("outline", "sm");
const primary = buttonClasses("primary", "sm");

function Feedback({ act }: { act: ReturnType<typeof useAction> }) {
  return (
    <>
      {act.error && <p role="alert" className="text-sm text-red-700">{act.error}</p>}
      {act.notice && <p className="text-sm text-emerald-700">✓ {act.notice}</p>}
    </>
  );
}

export function NoteForm({ vendorId }: { vendorId: string }) {
  const act = useAction();
  const [body, setBody] = useState("");
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        act.run(() => addNoteAction(vendorId, body), () => setBody(""), "Note added.");
      }}
    >
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} placeholder="Add a note for the team" className={fieldClasses} />
      <button disabled={act.pending || !body.trim()} className={primary}>
        Add note
      </button>
      <Feedback act={act} />
    </form>
  );
}

export function WalletForm({ vendorId, isOwner }: { vendorId: string; isOwner: boolean }) {
  const act = useAction();
  const [dollars, setDollars] = useState("");
  const [note, setNote] = useState("");
  const cents = Math.round(Number(dollars) * 100);
  const valid = Number.isFinite(cents) && cents !== 0;
  const needsOwner = !isOwner && Math.abs(cents) > LIMIT_CENTS;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (needsOwner)
          act.run(
            () => requestApprovalAction({ action: "wallet_adjust", vendorId, cents, reason: note }),
            () => (setDollars(""), setNote("")),
            "Sent to the owners for approval."
          );
        else act.run(() => walletAdjustAction({ vendorId, cents, note }), () => (setDollars(""), setNote("")), "Wallet adjusted.");
      }}
    >
      <div className="flex gap-2">
        <label className="block w-32 text-sm font-medium text-gray-900">
          Amount ($)
          <input
            inputMode="decimal"
            placeholder="5 or -5"
            value={dollars}
            onChange={(e) => setDollars(e.target.value)}
            className={fieldClasses}
          />
        </label>
        <label className="block flex-1 text-sm font-medium text-gray-900">
          Reason (the vendor sees it in their wallet)
          <input value={note} onChange={(e) => setNote(e.target.value)} className={fieldClasses} />
        </label>
      </div>
      <button disabled={act.pending || !valid || note.trim().length < 3} className={primary}>
        {needsOwner ? "Request owner approval" : cents < 0 ? "Debit wallet" : "Credit wallet"}
      </button>
      {!isOwner && <p className="text-xs text-gray-500">Over $20 needs an owner&apos;s approval.</p>}
      <Feedback act={act} />
    </form>
  );
}

export function TestVendorToggle({ vendorId, isTest, isOwner, isFounder = false }: { vendorId: string; isTest: boolean; isOwner: boolean; isFounder?: boolean }) {
  const act = useAction();
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  const label = isTest ? "Mark as real vendor" : "Mark as test vendor";
  // A Founder Member can never be a test vendor (founder-vendors-spec.md F12).
  if (isFounder && !isTest)
    return (
      <div className="space-y-1">
        <button type="button" className={btn} disabled aria-describedby="test-founder-hint">
          {label}
        </button>
        <p id="test-founder-hint" className="text-xs text-gray-500">
          Founder Members can&apos;t be test vendors.
        </p>
      </div>
    );
  return (
    <div className="space-y-2">
      <button type="button" className={btn} onClick={() => setOpen(!open)}>
        {isOwner ? label : `${label} (request owner approval)`}
      </button>
      {open && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(
              () =>
                isOwner
                  ? setTestVendorAction(vendorId, !isTest, reason)
                  : requestApprovalAction({ action: "set_test_vendor", vendorId, isTest: !isTest, reason }),
              () => setOpen(false),
              isOwner ? "Saved." : "Sent to the owners for approval."
            );
          }}
        >
          <input required minLength={3} placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} className={fieldClasses} />
          <button disabled={act.pending} className={primary}>
            Confirm
          </button>
        </form>
      )}
      <Feedback act={act} />
    </div>
  );
}

export function RevokeVerification({ vendorId, isOwner }: { vendorId: string; isOwner: boolean }) {
  const act = useAction();
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <button type="button" className={`${btn} text-red-700`} onClick={() => setOpen(!open)}>
        {isOwner ? "Revoke verification" : "Revoke verification (request owner approval)"}
      </button>
      {open && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (isOwner && !window.confirm("Revoke this vendor's Verified badge? Referral credit may be clawed back.")) return;
            act.run(
              () => (isOwner ? ownerRevokeAction(vendorId, reason) : requestApprovalAction({ action: "revoke_verification", vendorId, reason })),
              () => setOpen(false),
              isOwner ? "Verification revoked." : "Sent to the owners for approval."
            );
          }}
        >
          <input required minLength={3} placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} className={fieldClasses} />
          <button disabled={act.pending} className={primary}>
            Confirm
          </button>
        </form>
      )}
      <Feedback act={act} />
    </div>
  );
}

// ---- Founder Member (founder-vendors-spec.md v2 §2) ------------------------------------------------

export type FounderCriterion = { label: string; met: boolean; /** Blocks the grant when not met. */ blocking: boolean; href?: string };

const founderBtn = `${btn} text-amber-800 ring-amber-300 hover:bg-amber-50`;

export function GrantFounder({
  vendorId,
  businessName,
  founderAt,
  grantedBy,
  criteria,
  bonusText,
}: {
  vendorId: string;
  businessName: string;
  founderAt: string | null;
  /** "by Jordan", "original founder" */
  grantedBy: string | null;
  criteria: FounderCriterion[];
  /** e.g. "$40"; null when the bonus amount couldn't be read. */
  bonusText: string | null;
}) {
  const act = useAction();
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  if (founderAt)
    return (
      <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-[#2B6F84]">
        <FounderIcon className="size-5" /> Founder Member{" "}
        <span className="font-normal text-gray-600">
          since {new Date(founderAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" })}
          {grantedBy ? ` · ${grantedBy}` : ""}
        </span>
      </p>
    );

  const blocked = criteria.filter((c) => c.blocking && !c.met);
  const close = () => setOpen(false);
  return (
    <div className="space-y-2">
      <button type="button" className={founderBtn} onClick={() => (setReason(""), setOpen(true))}>
        <span aria-hidden="true">☆</span> Mark as Founder Member
      </button>
      <dialog
        ref={ref}
        aria-labelledby="founder-dialog-title"
        onClose={close}
        onClick={(e) => e.target === ref.current && close()}
        className="m-auto w-full max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40"
      >
        <form
          className="flex max-h-[90vh] flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(() => grantFounderAction(vendorId, reason), close, "Marked as a Founder Member.");
          }}
        >
          <header className="flex items-start justify-between gap-3 border-b border-gray-100 px-6 py-4">
            <h2 id="founder-dialog-title" className="text-lg font-semibold text-gray-900">
              Mark {businessName} as a Founder Member?
            </h2>
            <button type="button" aria-label="Close" onClick={close} className="text-gray-500 hover:text-gray-800">
              ✕
            </button>
          </header>
          <div className="space-y-4 overflow-y-auto px-6 py-4 text-sm">
            <p className="text-gray-700">
              This is permanent. The badge{bonusText ? ` and the ${bonusText} bonus` : " and the Founder bonus"} can&apos;t be taken back, and the
              vendor can&apos;t be marked as a test vendor.
            </p>
            <div>
              <p className="font-medium text-gray-900">Criteria</p>
              <ul className="mt-2 space-y-1.5">
                {criteria.map((c) => (
                  <li key={c.label} className="flex items-start gap-2">
                    <span aria-hidden="true" className={c.met ? "text-emerald-700" : c.blocking ? "text-red-700" : "text-gray-400"}>
                      {c.met ? "✔" : "✖"}
                    </span>
                    <span className={c.met ? "text-gray-800" : c.blocking ? "text-red-700" : "text-gray-600"}>
                      <span className="sr-only">{c.met ? "Met: " : "Not met: "}</span>
                      {c.href ? (
                        <a href={c.href} className="underline decoration-dotted hover:text-cyan-700">
                          {c.label}
                        </a>
                      ) : (
                        c.label
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {blocked.length > 0 ? (
                <p role="alert" className="mt-2 text-xs text-red-700">
                  Can&apos;t grant yet: {blocked.map((c) => c.label.toLowerCase()).join("; ")}.
                </p>
              ) : (
                <p className="mt-2 text-xs text-gray-500">Unchecked items don&apos;t block; it&apos;s your call.</p>
              )}
            </div>
            <label className="block font-medium text-gray-900">
              Reason (logged)
              <input required minLength={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} className={fieldClasses} />
            </label>
            <Feedback act={act} />
          </div>
          <footer className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
            <button type="button" className={btn} onClick={close}>
              Cancel
            </button>
            <button className={primary} disabled={act.pending || blocked.length > 0 || reason.trim().length < 3}>
              {act.pending ? "Saving…" : "Mark as Founder Member"}
            </button>
          </footer>
        </form>
      </dialog>
      {!open && <Feedback act={act} />}
    </div>
  );
}
