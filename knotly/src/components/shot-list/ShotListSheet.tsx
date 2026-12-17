// src/components/shot-list/ShotListSheet.tsx — the read-only Photo Shot List: groups in day order,
// priority as text (readable in black and white), Photo / Video tags, people and notes. Family Formals
// are numbered in shooting order with the point person on top. Used by the share link (/s/[token]),
// the PDF print pages and the vendor view.
import clsx from "clsx";
import { forMedia, groupShots, groupsInUse, MEDIA, PRIORITY, summary, type SharedShotList } from "@/lib/shot-list";
import { weddingDateLabel } from "@/lib/timeline";

export default function ShotListSheet({
  list,
  only = null,
  mustOnly = false,
  print = false,
}: {
  list: SharedShotList;
  /** Show only this vendor's part (plus "Both"). */
  only?: "photo" | "video" | null;
  mustOnly?: boolean;
  print?: boolean;
}) {
  const date = weddingDateLabel(list.wedding_date);
  const shots = list.items.filter((s) => forMedia(s, only) && (!mustOnly || s.priority === "must"));
  const groups = groupShots(shots, groupsInUse({ firstLook: list.first_look, packs: list.packs }));
  return (
    <div className={clsx("text-gray-900", print && "font-serif")}>
      <header className="text-center">
        <p className="text-xs font-semibold tracking-[0.2em] text-gray-500 uppercase">Photo shot list</p>
        <h1 className="font-display mt-1 text-2xl font-semibold">{list.partner_names || "Our wedding"}</h1>
        {(date || list.venue) && <p className="mt-1 text-sm text-gray-600">{[date, list.venue].filter(Boolean).join(" · ")}</p>}
        <p className="mt-1 text-xs text-gray-500">
          {summary(shots)}
          {only && ` · ${MEDIA[only]} and Both shots`}
          {mustOnly && " · Must-haves only"}
        </p>
      </header>

      {groups.length === 0 ? (
        <p className="mt-6 text-center text-sm text-gray-500">No shots here yet.</p>
      ) : (
        groups.map(({ group, shots: list2 }) => (
          <section key={group.key} className="mt-6 break-inside-avoid-page">
            <h2 className="border-b border-gray-300 pb-1 text-lg font-semibold">{group.label}</h2>
            {group.key === "family_formals" && list.point_person && (
              <p className="mt-1 text-sm text-gray-700">
                Point person: <strong>{list.point_person}</strong> (knows the family and can gather people)
              </p>
            )}
            <ol className="divide-y divide-gray-200">
              {list2.map((s, i) => (
                <li key={s.id} className="flex gap-3 py-2 text-sm break-inside-avoid">
                  {group.key === "family_formals" && <span className="w-6 shrink-0 text-right font-semibold tabular-nums">{i + 1}.</span>}
                  <div className="min-w-0 flex-1">
                    <p className={clsx(group.key === "family_formals" && print && "text-base", "font-medium")}>{s.description}</p>
                    {s.people.length > 0 && <p className="text-gray-700">With: {s.people.join(", ")}</p>}
                    {s.notes && <p className="mt-0.5 whitespace-pre-wrap text-gray-600">{s.notes}</p>}
                  </div>
                  <div className="shrink-0 text-right text-xs">
                    <p className={clsx("font-semibold", s.priority === "must" ? "text-gray-900" : "text-gray-600")}>{PRIORITY[s.priority]}</p>
                    {s.media !== "both" && <p className="text-gray-500">{MEDIA[s.media]} only</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))
      )}
    </div>
  );
}
