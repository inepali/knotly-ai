// src/components/admin/CategoryRequestActions.tsx — Release / Decline one category change request
// (vendor-category-lock-spec.md §4). Release unlocks "What you do"; the vendor chooses again.
"use client";
import { useState } from "react";
import { useAction } from "@/components/dashboard/useAction";
import { decideCategoryRequestAction, releaseVendorCategoryAction } from "@/app/admin/dashboard-actions";
import { buttonClasses, fieldClasses } from "@/components/ui/fields";

export default function CategoryRequestActions({ requestId, business }: { requestId: string; business: string }) {
  const act = useAction();
  const [note, setNote] = useState("");
  if (act.notice) return <p className="text-sm text-emerald-700">✓ {act.notice}</p>;
  return (
    <div className="space-y-2">
      <textarea
        className={fieldClasses}
        rows={2}
        maxLength={1000}
        placeholder="Note to the vendor (needed to decline)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClasses("primary", "sm")}
          disabled={act.pending}
          onClick={() => {
            if (!window.confirm(`Unlock ${business}'s category so they can choose again?`)) return;
            act.run(() => decideCategoryRequestAction({ requestId, release: true, note: note.trim() || undefined }), undefined, "Released; the vendor was emailed.");
          }}
        >
          Release
        </button>
        <button
          type="button"
          className={buttonClasses("outline", "sm")}
          disabled={act.pending || !note.trim()}
          title={note.trim() ? undefined : "Add a note for the vendor first"}
          onClick={() => act.run(() => decideCategoryRequestAction({ requestId, release: false, note: note.trim() }), undefined, "Declined; the vendor was emailed.")}
        >
          Decline
        </button>
      </div>
      {act.error && (
        <p role="alert" className="text-sm text-red-700">
          {act.error}
        </p>
      )}
    </div>
  );
}

/** Vendor 360 page: release without a request (e.g. after a call). Needs a note. */
export function ReleaseCategory({ vendorId }: { vendorId: string }) {
  const act = useAction();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  return (
    <div className="space-y-2">
      <button type="button" className={buttonClasses("outline", "sm")} onClick={() => setOpen(!open)}>
        Unlock category
      </button>
      {open && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(() => releaseVendorCategoryAction({ vendorId, note }), () => setOpen(false), "Category unlocked; the vendor was emailed.");
          }}
        >
          <input required minLength={3} placeholder="Reason" value={note} onChange={(e) => setNote(e.target.value)} className={fieldClasses} />
          <button disabled={act.pending} className={buttonClasses("primary", "sm")}>
            Confirm
          </button>
        </form>
      )}
      {act.error && (
        <p role="alert" className="text-sm text-red-700">
          {act.error}
        </p>
      )}
      {act.notice && <p className="text-sm text-emerald-700">✓ {act.notice}</p>}
    </div>
  );
}
