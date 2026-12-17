// src/components/shot-list/VendorShotListView.tsx — a vendor's copy of a couple's shot list: their part
// first (Photo or Video, plus Both), a toggle to show everything, PDF and email to their team.
"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import ShotListSheet from "@/components/shot-list/ShotListSheet";
import { MEDIA, type SharedShotList } from "@/lib/shot-list";
import { updatedLabel } from "@/lib/timeline";

export default function VendorShotListView({ list, shareUrl }: { list: SharedShotList; shareUrl: string | null }) {
  const [all, setAll] = useState(!list.viewer_media);
  const subject = encodeURIComponent(`Shot list: ${list.partner_names ?? "wedding"}`);
  const body = encodeURIComponent(
    shareUrl ? `The couple's shot list (view or save as PDF):\n\n${shareUrl}\n` : "The couple's shot list is attached as a PDF.\n"
  );
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="text-sm text-gray-500">{updatedLabel(list.updated_at)}</p>
        <div className="flex flex-wrap items-center gap-2">
          {list.viewer_media && (
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
              Show all shots (not just {MEDIA[list.viewer_media]})
            </label>
          )}
          <Button href={`mailto:?subject=${subject}&body=${body}`} size="sm" variant="outline" color="gray">Email</Button>
          <Button type="button" size="sm" onClick={() => window.print()}>Download PDF</Button>
        </div>
      </div>
      <div className="rounded-2xl bg-white p-6 ring-1 ring-gray-900/5 print:p-0 print:ring-0">
        <ShotListSheet list={list} only={all ? null : list.viewer_media} print />
      </div>
    </div>
  );
}
