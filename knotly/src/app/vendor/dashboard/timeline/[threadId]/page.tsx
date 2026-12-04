// A vendor's printable copy of a couple's wedding-day timeline (from their conversation), with
// the vendor's own parts highlighted.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireVendor } from "@/lib/vendor-session";
import TimelineSheet from "@/components/timeline/TimelineSheet";
import PrintButton from "@/components/invitations/PrintButton";
import { updatedLabel, type SharedTimeline } from "@/lib/timeline";

export const metadata: Metadata = { title: "Wedding-day timeline · Knotly", robots: { index: false } };

export default async function VendorTimelinePage(props: PageProps<"/vendor/dashboard/timeline/[threadId]">) {
  const { threadId } = await props.params;
  if (!z.uuid().safeParse(threadId).success) notFound();
  const { sb } = await requireVendor();
  const { data } = await sb.rpc("vendor_timeline", { p_thread: threadId });
  if (!data) notFound();
  const t = data as SharedTimeline;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-2 print:hidden">
        <p className="text-sm text-gray-500">{updatedLabel(t.updated_at)}</p>
        <PrintButton />
      </div>
      <div className="rounded-2xl bg-white p-6 ring-1 ring-gray-900/5 print:p-0 print:ring-0">
        <TimelineSheet t={t} highlight print />
      </div>
    </div>
  );
}
