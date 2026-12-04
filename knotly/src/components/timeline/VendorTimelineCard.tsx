// src/components/timeline/VendorTimelineCard.tsx — in a vendor's conversation: the couple has shared
// their wedding-day timeline with them. A summary and a link to the full (printable) copy.
import Link from "next/link";
import { formatTime, updatedLabel, type SharedTimeline } from "@/lib/timeline";

export default function VendorTimelineCard({ t, threadId }: { t: SharedTimeline; threadId: string }) {
  const me = t.contacts.find((c) => c.mine);
  const mine = t.events.filter((e) => e.mine);
  return (
    <section aria-label="Wedding-day timeline" className="mb-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-medium text-gray-900">Wedding-day timeline shared with you</p>
        <span className="text-xs text-gray-500">{updatedLabel(t.updated_at)}</span>
      </div>
      <p className="mt-1 text-gray-700">
        {me?.arrival_time ? <>You arrive at <strong>{formatTime(me.arrival_time)}</strong> · </> : null}
        {t.events.length} items{mine.length ? `, ${mine.length} involving you` : ""}
        {mine[0] && <> · first: {formatTime(mine[0].starts_at)} {mine[0].title}</>}
      </p>
      <Link href={`/vendor/dashboard/timeline/${threadId}`} className="mt-2 inline-block font-medium text-cyan-700 underline">
        Open the full timeline →
      </Link>
    </section>
  );
}
