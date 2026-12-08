// src/components/admin/dashboard/VendorAdminActions.tsx — actions on the vendor 360 page
// (admin-dashboard-spec.md §8). Each needs a reason and is logged. Owner-only ones (§1a) show
// "Request owner approval" for admins instead of disappearing.
"use client";
import { useState } from "react";
import { useAction } from "@/components/dashboard/useAction";
import {
  addNoteAction,
  ownerRevokeAction,
  requestApprovalAction,
  setTestVendorAction,
  walletAdjustAction,
} from "@/app/admin/dashboard-actions";
import { fieldClasses } from "@/components/ui/fields";

const LIMIT_CENTS = 2000;
const btn = "rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40";
const primary = "rounded-lg bg-gray-800 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40";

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
        <label className="w-32 text-xs text-gray-600">
          Amount ($)
          <input
            inputMode="decimal"
            placeholder="5 or -5"
            value={dollars}
            onChange={(e) => setDollars(e.target.value)}
            className={fieldClasses}
          />
        </label>
        <label className="flex-1 text-xs text-gray-600">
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

export function TestVendorToggle({ vendorId, isTest, isOwner }: { vendorId: string; isTest: boolean; isOwner: boolean }) {
  const act = useAction();
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  const label = isTest ? "Mark as real vendor" : "Mark as test vendor";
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
