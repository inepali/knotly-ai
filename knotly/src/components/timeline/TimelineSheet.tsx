// src/components/timeline/TimelineSheet.tsx — the read-only wedding-day timeline: the day, then the
// vendor contacts. Used by the share link (/t/[token]), the PDF print page and the vendor view.
import clsx from "clsx";
import { formatRange, formatTime, weddingDateLabel, type SharedTimeline, type Visibility } from "@/lib/timeline";

const PARTY: Record<Visibility, string | null> = { everyone: null, party: "Wedding party", couple: "Couple only" };

export default function TimelineSheet({ t, highlight = false, print = false }: { t: SharedTimeline; highlight?: boolean; print?: boolean }) {
  const date = weddingDateLabel(t.wedding_date);
  const mine = highlight ? t.contacts.find((c) => c.mine) : null;
  return (
    <div className={clsx("text-gray-900", print && "font-serif")}>
      <header className="text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-gray-500 uppercase">Wedding-day timeline</p>
        <h1 className="font-display mt-1 text-2xl font-semibold">{t.partner_names || "Our wedding"}</h1>
        {(date || t.venue) && <p className="mt-1 text-sm text-gray-600">{[date, t.venue].filter(Boolean).join(" · ")}</p>}
      </header>

      {mine && (
        <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-center text-sm text-amber-900 ring-1 ring-amber-200 print:ring-0">
          {mine.arrival_time ? <>You arrive at <strong>{formatTime(mine.arrival_time)}</strong>. </> : null}
          Your parts are highlighted.
        </p>
      )}

      {t.events.length === 0 ? (
        <p className="mt-6 text-center text-sm text-gray-500">The couple hasn&apos;t added anything yet.</p>
      ) : (
        <ol className="mt-6 divide-y divide-gray-200 border-y border-gray-200">
          {t.events.map((e) => (
            <li key={e.id} className={clsx("flex gap-4 px-2 py-3 break-inside-avoid", highlight && e.mine && "bg-amber-50 print:bg-transparent")}>
              <div className="w-36 shrink-0 text-sm font-semibold tabular-nums">{formatRange(e)}</div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium">
                  {highlight && e.mine && <span className="mr-1 text-amber-700" aria-label="Your part">★</span>}
                  {e.title}
                  {PARTY[e.visibility] && <span className="ml-2 text-xs font-normal text-gray-500">({PARTY[e.visibility]})</span>}
                </p>
                {e.location && <p className="text-gray-600">{e.location}</p>}
                {e.notes && <p className="mt-0.5 whitespace-pre-wrap text-gray-600">{e.notes}</p>}
                {e.who.length > 0 && <p className="mt-0.5 text-xs text-gray-500">{e.who.join(" · ")}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}

      {t.contacts.length > 0 && (
        <section className={clsx("mt-8", print && "break-before-page")}>
          <h2 className="text-lg font-semibold">Vendor contacts</h2>
          <table className="mt-2 w-full text-left text-sm">
            <thead className="border-b border-gray-300 text-xs text-gray-500 uppercase">
              <tr>
                <th className="py-1 pr-3 font-medium">Vendor</th>
                <th className="py-1 pr-3 font-medium">Arrives</th>
                <th className="py-1 pr-3 font-medium">Day-of contact</th>
                <th className="py-1 font-medium">Phone / email</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {t.contacts.map((c, i) => (
                <tr key={i} className={clsx("align-top", highlight && c.mine && "bg-amber-50 print:bg-transparent")}>
                  <td className="py-2 pr-3">
                    <p className="font-medium">{c.name}</p>
                    {c.role && <p className="text-xs text-gray-500">{c.role}</p>}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{formatTime(c.arrival_time) || "—"}</td>
                  <td className="py-2 pr-3">{c.contact_name || "—"}</td>
                  <td className="py-2">
                    {c.phone && (
                      <a className="block text-cyan-700 print:text-gray-900" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>
                        {c.phone}
                      </a>
                    )}
                    {c.email && (
                      <a className="block break-all text-cyan-700 print:text-gray-900" href={`mailto:${c.email}`}>
                        {c.email}
                      </a>
                    )}
                    {!c.phone && !c.email && "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
