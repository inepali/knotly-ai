// Printable wedding-day timeline (all items, including couple-only) and the vendor contacts sheet.
import type { Metadata } from "next";
import { requireAddon } from "@/lib/addon-access";
import { loadTimeline } from "@/lib/actions/timeline";
import TimelineSheet from "@/components/timeline/TimelineSheet";
import PrintButton from "@/components/invitations/PrintButton";
import type { SharedTimeline } from "@/lib/timeline";

export const metadata: Metadata = { title: "Wedding-day timeline · Knotly", robots: { index: false } };

export default async function PrintTimeline() {
  const { sb, userId } = await requireAddon("timeline");
  const r = await loadTimeline(sb, userId);
  if (!r.ok) return <p className="p-8 text-sm text-red-600">{r.error}</p>;
  const d = r.data;
  const nameOf = new Map(d.contacts.map((c) => [c.id, c.name]));
  // The couple's own copy keeps couple-only items (marked) but never shows their private contact notes.
  const t: SharedTimeline = {
    partner_names: d.partnerNames,
    wedding_date: d.weddingDate,
    venue: d.venue,
    updated_at: null,
    events: d.items.map((i) => ({
      id: i.id,
      starts_at: i.starts_at,
      duration_min: i.duration_min,
      title: i.title,
      location: i.location,
      notes: i.notes,
      visibility: i.visibility,
      who: i.contact_ids.map((id) => nameOf.get(id)).filter((n): n is string => !!n),
      mine: false,
    })),
    contacts: [...d.contacts]
      .sort((a, b) => (a.arrival_time ?? "99").localeCompare(b.arrival_time ?? "99"))
      .map((c) => ({ name: c.name, role: c.role, contact_name: c.contact_name, phone: c.phone, email: c.email, arrival_time: c.arrival_time, mine: false })),
  };
  return (
    <main className="mx-auto max-w-3xl p-8">
      <style>{`@page { margin: 0.5in }`}</style>
      <div className="mb-6 flex items-center justify-between print:hidden">
        <p className="text-sm text-gray-600">Your copy includes couple-only items. The share link leaves them out.</p>
        <PrintButton />
      </div>
      <TimelineSheet t={t} print />
    </main>
  );
}
