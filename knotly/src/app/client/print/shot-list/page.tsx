// Printable Photo Shot List (browser print-to-PDF). ?must=1 prints must-haves only.
import type { Metadata } from "next";
import { requireAddon } from "@/lib/addon-access";
import { loadShotList } from "@/lib/actions/shot-list";
import ShotListSheet from "@/components/shot-list/ShotListSheet";
import PrintButton from "@/components/invitations/PrintButton";
import type { SharedShotList } from "@/lib/shot-list";

export const metadata: Metadata = { title: "Photo shot list · Knotly", robots: { index: false } };

export default async function PrintShotList(props: PageProps<"/client/print/shot-list">) {
  const sp = await props.searchParams;
  const { sb, userId } = await requireAddon("shot_list");
  const r = await loadShotList(sb, userId);
  if (!r.ok) return <p className="p-8 text-sm text-red-600">{r.error}</p>;
  const d = r.data;
  const list: SharedShotList = {
    partner_names: d.partnerNames,
    wedding_date: d.weddingDate,
    venue: d.venue,
    point_person: d.settings.pointPerson,
    first_look: d.settings.firstLook,
    packs: d.settings.packs,
    viewer_media: null,
    updated_at: null,
    items: d.shots
      .filter((s) => !s.hidden)
      .map((s) => ({ id: s.id, group_key: s.group_key, pack_key: s.pack_key, description: s.description, priority: s.priority, media: s.media, notes: s.notes, sort: s.sort, people: s.people })),
  };
  return (
    <main className="mx-auto max-w-3xl p-8">
      <style>{`@page { size: letter; margin: 0.5in }`}</style>
      <div className="mb-6 flex items-center justify-end print:hidden">
        <PrintButton />
      </div>
      <ShotListSheet list={list} mustOnly={sp.must === "1"} print />
    </main>
  );
}
