// src/components/admin/traditions/PackStatusPill.tsx — a tradition pack's review status.
import type { PackStatus } from "@/lib/tradition-pack-admin";

const LOOK: Record<PackStatus, [string, string, string]> = {
  draft: ["Draft", "bg-gray-100 text-gray-700", "bg-gray-400"],
  in_review: ["In review", "bg-amber-50 text-amber-800", "bg-amber-500"],
  published: ["Published", "bg-emerald-50 text-emerald-700", "bg-emerald-500"],
  archived: ["Archived", "bg-gray-100 text-gray-500", "bg-gray-300"],
};

export function PackStatusPill({ status, live }: { status: PackStatus; live: boolean }) {
  const [label, cls, dot] = LOOK[status];
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
        {label}
      </span>
      {status === "in_review" && live && <span className="text-xs text-gray-600">Last approved version is live</span>}
    </span>
  );
}
