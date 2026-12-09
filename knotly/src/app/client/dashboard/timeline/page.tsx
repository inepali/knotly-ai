// Wedding-Day Timeline (add-on): the day hour by hour, vendor contacts, share link and PDF.
// Spec: wedding-day-timeline-spec.md.
import { requireAddon } from "@/lib/addon-access";
import { loadTimeline } from "@/lib/actions/timeline";
import { requestSiteUrl } from "@/lib/site";
import TimelineEditor from "@/components/timeline/TimelineEditor";

export const metadata = { title: "Wedding-day timeline · Knotly" };

export default async function TimelinePage() {
  const { sb, userId } = await requireAddon("timeline");
  const r = await loadTimeline(sb, userId);
  if (!r.ok) return <p className="text-sm text-red-600">{r.error}</p>;
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Wedding-day timeline</h1>
      <p className="mt-1 text-sm text-gray-600">
        Plan the day hour by hour and tag the vendors involved. Knotly vendors you add see it in your conversation; share the
        link or PDF with everyone else.
      </p>
      <TimelineEditor data={r.data} baseUrl={await requestSiteUrl()} />
    </div>
  );
}
