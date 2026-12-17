// src/components/shot-list/VendorShotListCard.tsx — in a photographer's or videographer's conversation:
// the couple has shared their Photo Shot List. A summary, the full list, PDF and email to the team.
import Link from "next/link";
import { forMedia, MEDIA, summary, type SharedShotList } from "@/lib/shot-list";
import { updatedLabel } from "@/lib/timeline";

export default function VendorShotListCard({ list, threadId }: { list: SharedShotList; threadId: string }) {
  const mine = list.items.filter((s) => forMedia(s, list.viewer_media));
  return (
    <section aria-label="Photo shot list" className="mb-4 rounded-xl border border-violet-200 bg-violet-50/60 p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-gray-900">Photo shot list shared with you</p>
        <span className="text-xs text-gray-500">{updatedLabel(list.updated_at)}</span>
      </div>
      <p className="mt-1 text-gray-700">
        {summary(mine)}
        {list.viewer_media && ` (${MEDIA[list.viewer_media]} and Both)`}
      </p>
      <Link href={`/vendor/dashboard/shot-list/${threadId}`} className="mt-2 inline-block font-medium text-cyan-700 underline">
        Open, download or email the shot list →
      </Link>
    </section>
  );
}
