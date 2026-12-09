// src/components/timeline/TimelineEditor.tsx — the couple's wedding-day timeline: items with times,
// who's involved and visibility; the vendor contacts sheet; template, share link and PDF.
"use client";
import { useState } from "react";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { fieldClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { useAction } from "@/components/dashboard/useAction";
import {
  applyTimelineTemplateAction,
  deleteTimelineContactAction,
  deleteTimelineItemAction,
  resetTimelineLinkAction,
  saveTimelineContactAction,
  saveTimelineItemAction,
} from "@/app/client/dashboard/actions";
import { formatRange, formatTime, overlapping, VISIBILITY, type TimelineContact, type TimelineItem, type Visibility } from "@/lib/timeline";
import type { KnotlyCandidate, loadTimeline } from "@/lib/actions/timeline";

type Data = Extract<Awaited<ReturnType<typeof loadTimeline>>, { ok: true }>["data"];

export default function TimelineEditor({ data, baseUrl }: { data: Data; baseUrl: string }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [contactEdit, setContactEdit] = useState<string | "new" | null>(null);
  const del = useAction();
  const overlaps = overlapping(data.items);
  const nameOf = new Map(data.contacts.map((c) => [c.id, c.name]));

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-4">
        <ShareBar token={data.shareToken} baseUrl={baseUrl} />

        {data.items.length === 0 && editing !== "new" ? (
          <TemplateStart />
        ) : (
          <section className={clsx(panelClasses, "p-5")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">The day</h2>
              <Button type="button" color="cyan" onClick={() => setEditing("new")}>Add item</Button>
            </div>
            {del.error && <p role="alert" className="mt-2 text-sm text-red-600">{del.error}</p>}
            {editing === "new" && (
              <ItemForm contacts={data.contacts} onDone={() => setEditing(null)} />
            )}
            <ol className="mt-3 divide-y divide-gray-100">
              {data.items.map((i) =>
                editing === i.id ? (
                  <li key={i.id} className="py-2">
                    <ItemForm item={i} contacts={data.contacts} onDone={() => setEditing(null)} />
                  </li>
                ) : (
                  <li key={i.id} className="flex gap-3 py-3">
                    <div className="w-32 shrink-0 text-sm font-semibold tabular-nums">{formatRange(i)}</div>
                    <div className="min-w-0 flex-1 text-sm">
                      <p className="font-medium">
                        {i.title}
                        {i.visibility !== "everyone" && (
                          <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-normal text-gray-600">{VISIBILITY[i.visibility]}</span>
                        )}
                        {overlaps.has(i.id) && (
                          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-900">Overlaps</span>
                        )}
                      </p>
                      {i.location && <p className="text-gray-600">{i.location}</p>}
                      {i.notes && <p className="whitespace-pre-wrap text-gray-600">{i.notes}</p>}
                      {i.contact_ids.length > 0 && (
                        <p className="mt-0.5 text-xs text-gray-500">{i.contact_ids.map((id) => nameOf.get(id)).filter(Boolean).join(" · ")}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-start gap-2 text-xs">
                      <button type="button" className="text-cyan-700 underline" onClick={() => setEditing(i.id)}>Edit</button>
                      <button
                        type="button"
                        className="text-gray-500 underline"
                        disabled={del.pending}
                        onClick={() => confirm(`Delete "${i.title}"?`) && del.run(() => deleteTimelineItemAction({ id: i.id }))}
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                )
              )}
            </ol>
          </section>
        )}
      </div>

      <aside className="space-y-4">
        <section className={clsx(panelClasses, "p-5")}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Vendor contacts</h2>
            <button type="button" className="text-sm text-cyan-700 underline" onClick={() => setContactEdit("new")}>Add other vendor</button>
          </div>
          <p className="mt-1 text-xs text-gray-500">Arrival times and day-of phones print on page 2. Your notes stay private.</p>
          {contactEdit === "new" && <ContactForm onDone={() => setContactEdit(null)} />}
          <ul className="mt-3 space-y-3">
            {data.contacts.map((c) =>
              contactEdit === c.id ? (
                <li key={c.id}><ContactForm contact={c} onDone={() => setContactEdit(null)} /></li>
              ) : (
                <ContactRow key={c.id} c={c} onEdit={() => setContactEdit(c.id)} />
              )
            )}
          </ul>
          {data.candidates.length > 0 && <KnotlyPicker candidates={data.candidates} />}
          {data.contacts.length === 0 && data.candidates.length === 0 && (
            <p className="mt-3 text-sm text-gray-600">
              Vendors you message on Knotly show up here to add. Add your venue, officiant or anyone else with “Add other vendor”.
            </p>
          )}
        </section>
      </aside>
    </div>
  );
}

function ShareBar({ token, baseUrl }: { token: string; baseUrl: string }) {
  const reset = useAction();
  const [copied, setCopied] = useState(false);
  const url = `${baseUrl.replace(/\/$/, "")}/t/${token}`;
  return (
    <section className={clsx(panelClasses, "flex flex-wrap items-center gap-2 p-4 text-sm")}>
      <span className="font-medium">Share:</span>
      <input readOnly value={url} aria-label="Share link" className={clsx(fieldClasses, "min-w-0 flex-1")} onFocus={(e) => e.currentTarget.select()} />
      <Button
        type="button"
        variant="outline"
        color="gray"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {}
        }}
      >
        {copied ? "Copied ✔" : "Copy link"}
      </Button>
      <Button href="/client/print/timeline" variant="outline" color="gray" target="_blank">PDF</Button>
      <button
        type="button"
        className="text-xs text-gray-500 underline"
        disabled={reset.pending}
        onClick={() => confirm("Make a new link? The old link will stop working.") && reset.run(() => resetTimelineLinkAction(), undefined, "New link made.")}
      >
        Reset link
      </button>
      <p className="w-full text-xs text-gray-500">
        Anyone with the link sees Everyone and Wedding-party items and the vendor contacts. Couple-only items stay private.
        {reset.notice && <span className="ml-1 text-emerald-700">{reset.notice}</span>}
        {reset.error && <span className="ml-1 text-red-600">{reset.error}</span>}
      </p>
    </section>
  );
}

function TemplateStart() {
  const act = useAction();
  const [ceremony, setCeremony] = useState("16:00");
  return (
    <section className={clsx(panelClasses, "p-6")}>
      <h2 className="font-semibold">Start with a template</h2>
      <p className="mt-1 text-sm text-gray-600">
        We&apos;ll draft a typical day around your ceremony time (hair &amp; makeup, first look, photos, cocktail hour, dinner,
        toasts, dances, send-off). Change anything afterwards.
      </p>
      <form
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          act.run(() => applyTimelineTemplateAction({ ceremony }));
        }}
      >
        <label className="block text-sm font-medium text-gray-900">
          <span className={labelClasses}>Ceremony starts</span>
          <input type="time" required value={ceremony} onChange={(e) => setCeremony(e.target.value)} className={fieldClasses} />
        </label>
        <Button type="submit" color="cyan" disabled={act.pending}>Create my timeline</Button>
      </form>
      {act.error && <p role="alert" className="mt-2 text-sm text-red-600">{act.error}</p>}
    </section>
  );
}

function ItemForm({ item, contacts, onDone }: { item?: TimelineItem; contacts: TimelineContact[]; onDone: () => void }) {
  const act = useAction();
  const [f, setF] = useState({
    starts_at: item?.starts_at ?? "",
    duration: item?.duration_min ? String(item.duration_min) : "",
    title: item?.title ?? "",
    location: item?.location ?? "",
    notes: item?.notes ?? "",
    visibility: (item?.visibility ?? "everyone") as Visibility,
    contact_ids: item?.contact_ids ?? [],
    shift: false,
  });
  const moved = item && f.starts_at && f.starts_at !== item.starts_at;
  const toggle = (id: string) =>
    setF((s) => ({ ...s, contact_ids: s.contact_ids.includes(id) ? s.contact_ids.filter((x) => x !== id) : [...s.contact_ids, id] }));

  return (
    <form
      className="my-3 space-y-3 rounded-xl border border-cyan-200 bg-cyan-50/40 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        act.run(
          () =>
            saveTimelineItemAction({
              id: item?.id,
              starts_at: f.starts_at,
              duration_min: f.duration ? Number(f.duration) : null,
              title: f.title,
              location: f.location,
              notes: f.notes,
              visibility: f.visibility,
              contact_ids: f.contact_ids,
              shift_following: !!moved && f.shift,
            }),
          onDone
        );
      }}
    >
      <div className="grid gap-3 sm:grid-cols-[8rem_7rem_minmax(0,1fr)]">
        <label className="block text-sm font-medium text-gray-900">
          <span className={labelClasses}>Starts</span>
          <input type="time" required value={f.starts_at} onChange={(e) => setF({ ...f, starts_at: e.target.value })} className={fieldClasses} />
        </label>
        <label className="block text-sm font-medium text-gray-900">
          <span className={labelClasses}>Minutes</span>
          <input type="number" min={1} max={720} value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} className={fieldClasses} placeholder="30" />
        </label>
        <label className="block text-sm font-medium text-gray-900">
          <span className={labelClasses}>What</span>
          <input required maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={fieldClasses} placeholder="Ceremony" />
        </label>
      </div>
      {moved && (
        <label className="flex items-center gap-2 text-sm text-gray-800">
          <input type="checkbox" checked={f.shift} onChange={(e) => setF({ ...f, shift: e.target.checked })} />
          Move everything after this by the same amount
        </label>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-gray-900">
          <span className={labelClasses}>Where</span>
          <input maxLength={120} value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} className={fieldClasses} placeholder="Garden terrace" />
        </label>
        <label className="block text-sm font-medium text-gray-900">
          <span className={labelClasses}>Who can see it</span>
          <select value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value as Visibility })} className={fieldClasses}>
            {(Object.keys(VISIBILITY) as Visibility[]).map((v) => (
              <option key={v} value={v}>{VISIBILITY[v]}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-sm font-medium text-gray-900">
        <span className={labelClasses}>Notes</span>
        <textarea rows={2} maxLength={1000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className={fieldClasses} placeholder="Shot list, song, who to gather…" />
      </label>
      {contacts.length > 0 && (
        <fieldset className="text-sm">
          <legend className={labelClasses}>Vendors involved</legend>
          <div className="flex flex-wrap gap-2">
            {contacts.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={f.contact_ids.includes(c.id)}
                onClick={() => toggle(c.id)}
                className={clsx(
                  "rounded-full border px-3 py-1 text-xs",
                  f.contact_ids.includes(c.id) ? "border-cyan-700 bg-cyan-700 text-white" : "border-gray-300 text-gray-700 hover:border-gray-400"
                )}
              >
                {c.name}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <div className="flex items-center gap-2">
        <Button type="submit" color="cyan" disabled={act.pending}>{item ? "Save" : "Add"}</Button>
        <Button type="button" variant="outline" color="gray" onClick={onDone}>Cancel</Button>
        {act.error && <p role="alert" className="text-sm text-red-600">{act.error}</p>}
      </div>
    </form>
  );
}

function ContactRow({ c, onEdit }: { c: TimelineContact; onEdit: () => void }) {
  const act = useAction();
  return (
    <li className="text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">
            {c.name}
            {c.vendor_id && <span className="ml-1 rounded bg-cyan-50 px-1.5 py-0.5 text-xs font-semibold text-cyan-800">KNOTLY</span>}
          </p>
          <p className="text-xs text-gray-600">
            {[c.role, c.arrival_time && `arrives ${formatTime(c.arrival_time)}`, c.phone].filter(Boolean).join(" · ") || "Add arrival time and phone"}
          </p>
        </div>
        <div className="flex shrink-0 gap-2 text-xs">
          <button type="button" className="text-cyan-700 underline" onClick={onEdit}>Edit</button>
          <button
            type="button"
            className="text-gray-500 underline"
            disabled={act.pending}
            onClick={() => confirm(`Remove ${c.name} from the timeline?`) && act.run(() => deleteTimelineContactAction({ id: c.id }))}
          >
            Remove
          </button>
        </div>
      </div>
      {act.error && <p role="alert" className="text-xs text-red-600">{act.error}</p>}
    </li>
  );
}

function ContactForm({ contact, preset, onDone }: { contact?: TimelineContact; preset?: KnotlyCandidate; onDone: () => void }) {
  const act = useAction();
  const [f, setF] = useState({
    name: contact?.name ?? preset?.name ?? "",
    role: contact?.role ?? preset?.category ?? "",
    contact_name: contact?.contact_name ?? "",
    phone: contact?.phone ?? preset?.phone ?? "",
    email: contact?.email ?? "",
    arrival_time: contact?.arrival_time ?? "",
    notes: contact?.notes ?? "",
  });
  const knotly = !!(contact?.vendor_id ?? preset?.vendor_id);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="mt-3 space-y-2 rounded-xl border border-cyan-200 bg-cyan-50/40 p-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        act.run(() => saveTimelineContactAction({ id: contact?.id, vendor_id: contact?.vendor_id ?? preset?.vendor_id ?? null, ...f }), onDone);
      }}
    >
      <input required maxLength={100} value={f.name} onChange={set("name")} readOnly={knotly} className={clsx(fieldClasses, knotly && "bg-gray-50")} placeholder="Name (e.g. Grace Chapel)" aria-label="Name" />
      <input maxLength={60} value={f.role} onChange={set("role")} className={fieldClasses} placeholder="Role (venue, officiant, DJ…)" aria-label="Role" />
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm font-medium text-gray-900">
          Arrives
          <input type="time" value={f.arrival_time} onChange={set("arrival_time")} className={fieldClasses} />
        </label>
        <label className="block text-sm font-medium text-gray-900">
          Day-of contact
          <input maxLength={80} value={f.contact_name} onChange={set("contact_name")} className={fieldClasses} placeholder="Name" />
        </label>
      </div>
      <input type="tel" maxLength={30} value={f.phone} onChange={set("phone")} className={fieldClasses} placeholder="Day-of phone" aria-label="Phone" />
      <input type="email" maxLength={120} value={f.email} onChange={set("email")} className={fieldClasses} placeholder="Email (optional)" aria-label="Email" />
      <input maxLength={500} value={f.notes} onChange={set("notes")} className={fieldClasses} placeholder="Private note (only you see this)" aria-label="Private note" />
      <div className="flex items-center gap-2">
        <Button type="submit" color="cyan" disabled={act.pending}>Save</Button>
        <Button type="button" variant="outline" color="gray" onClick={onDone}>Cancel</Button>
      </div>
      {act.error && <p role="alert" className="text-xs text-red-600">{act.error}</p>}
    </form>
  );
}

function KnotlyPicker({ candidates }: { candidates: KnotlyCandidate[] }) {
  const [adding, setAdding] = useState<KnotlyCandidate | null>(null);
  return (
    <div className="mt-4 border-t border-gray-100 pt-3">
      <p className="text-xs font-semibold text-gray-500 uppercase">Your Knotly vendors</p>
      <p className="text-xs text-gray-500">Adding one shares this timeline with them in your conversation.</p>
      {adding ? (
        <ContactForm preset={adding} onDone={() => setAdding(null)} />
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {candidates.map((c) => (
            <li key={c.vendor_id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">{c.name}{c.category && <span className="text-xs text-gray-500"> · {c.category}</span>}</span>
              <button type="button" className="shrink-0 text-xs text-cyan-700 underline" onClick={() => setAdding(c)}>Add</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

