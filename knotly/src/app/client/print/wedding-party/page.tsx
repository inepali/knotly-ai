// Printable wedding party list (Download PDF on the Wedding Party page): grouped by side, with
// positions, email and phone. Notes are left out (they're the couple's own).
import type { Metadata } from "next";
import { requireCouple } from "@/lib/couple-session";
import { loadWeddingParty } from "@/lib/actions/wedding-party";
import PrintButton from "@/components/invitations/PrintButton";
import { PARTY_SIDES, partySideLabels } from "@/lib/wedding-party";

export const metadata: Metadata = { title: "Wedding party · Knotly", robots: { index: false } };

export default async function PrintWeddingParty() {
  const { sb, userId } = await requireCouple();
  const { project, members } = await loadWeddingParty(sb, userId);
  const labels = partySideLabels(project?.partner_names ?? null);
  return (
    <main className="mx-auto max-w-3xl p-8 text-gray-900">
      <style>{`@page { margin: 0.5in }`}</style>
      <div className="mb-6 flex items-center justify-between print:hidden">
        <p className="text-sm text-gray-600">Notes stay private and aren&apos;t printed.</p>
        <PrintButton />
      </div>
      <h1 className="text-center font-serif text-3xl">Wedding Party</h1>
      {project?.partner_names && <p className="mt-1 text-center text-sm text-gray-600">{project.partner_names}</p>}
      {members.length === 0 && <p className="mt-8 text-center text-sm text-gray-600">No members yet.</p>}
      {PARTY_SIDES.map((side) => {
        const group = members.filter((m) => m.side === side);
        if (!group.length) return null;
        return (
          <section key={side} className="mt-8 break-inside-avoid">
            <h2 className="border-b border-gray-300 pb-1 font-serif text-xl">{side === "both" ? "Both Sides" : labels[side]}</h2>
            <table className="mt-2 w-full text-sm">
              <tbody>
                {group.map((m) => (
                  <tr key={m.id} className="border-b border-gray-100 align-top">
                    <td className="py-2 pr-4 font-semibold">{m.name}</td>
                    <td className="py-2 pr-4 text-gray-700">{m.position ?? ""}</td>
                    <td className="py-2 pr-4 text-gray-700">{m.phone ?? ""}</td>
                    <td className="py-2 text-gray-700">{m.email ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </main>
  );
}
