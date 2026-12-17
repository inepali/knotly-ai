// src/components/shot-list/ShotListEditor.tsx — the couple's Photo Shot List: shots grouped by part of
// the day, add/edit in a dialog (group, description, priority, Photo/Video/Both, people, notes),
// cultural packs, First Look, Family Formals point person, sharing and the PDF.
// Spec: photo-shot-list-spec.md.
"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { checkClasses, fieldClasses, hintClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { useAction } from "@/components/dashboard/useAction";
import {
  deleteShotAction,
  moveShotAction,
  resetShotListLinkAction,
  resetShotStarterAction,
  saveShotAction,
  saveShotSettingsAction,
  setShotHiddenAction,
  setShotPackAction,
  setShotShareAction,
} from "@/app/client/dashboard/actions";
import {
  applyFilter,
  groupLabel,
  groupShots,
  groupsInUse,
  MEDIA,
  PACKS,
  PRIORITY,
  summary,
  type Media,
  type Priority,
  type ShotFilter,
} from "@/lib/shot-list";
import type { ShotListData } from "@/lib/actions/shot-list";

type Shot = ShotListData["shots"][number];
type Person = ShotListData["people"][number];

const FILTERS: { key: ShotFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "must", label: "Must have" },
  { key: "photo", label: "Photo" },
  { key: "video", label: "Video" },
  { key: "people", label: "Has people" },
];

const PRIORITY_BADGE: Record<Priority, string> = {
  must: "bg-rose-100 text-rose-800",
  important: "bg-amber-100 text-amber-900",
  nice: "bg-gray-100 text-gray-700",
};

const dialogClasses = "m-auto w-full max-w-2xl rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40";

function useDialog(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);
  return ref;
}

export default function ShotListEditor({ data, baseUrl }: { data: ShotListData; baseUrl: string }) {
  const [filter, setFilter] = useState<ShotFilter>("all");
  const [editing, setEditing] = useState<Shot | "new" | null>(null);
  const [packsOpen, setPacksOpen] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const act = useAction();
  const [confirm, confirmDialog] = useConfirm();

  const groups = groupsInUse({ firstLook: data.settings.firstLook, packs: data.settings.packs });
  const visible = data.shots.filter((s) => !s.hidden && groups.some((g) => g.key === s.group_key));
  const shown = applyFilter(visible, filter);
  const grouped = groupShots(shown, groups);
  const hidden = data.shots.filter((s) => s.hidden && groups.some((g) => g.key === s.group_key));

  const remove = async (s: Shot) => {
    const own = !s.template_key;
    const ok = await confirm({
      title: own ? `Delete "${s.description}"?` : `Hide "${s.description}"?`,
      message: own ? "This shot is removed from your list." : "It's a starter shot, so it's hidden. You can show it again any time.",
      confirmLabel: own ? "Delete" : "Hide",
      tone: own ? "danger" : "default",
    });
    if (ok) act.run(() => deleteShotAction({ id: s.id }));
  };

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-4">
        <section className={clsx(panelClasses, "flex flex-wrap items-center gap-3 p-4")}>
          <Button type="button" onClick={() => setEditing("new")}>Add shot</Button>
          <Button href="/client/print/shot-list" target="_blank" variant="outline" color="gray">Download PDF</Button>
          <Button href="/client/print/shot-list?must=1" target="_blank" variant="outline" color="gray">PDF: must-haves only</Button>
          <p className="ml-auto text-sm text-gray-600">{summary(visible)}</p>
        </section>

        <section className={clsx(panelClasses, "space-y-3 p-4")}>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter shots">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={clsx(
                  "rounded-full border px-3 py-1 text-xs",
                  filter === f.key ? "border-cyan-700 bg-cyan-700 text-white" : "border-gray-300 text-gray-700 hover:border-gray-400"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className={checkClasses}
                checked={data.settings.firstLook}
                disabled={act.pending}
                onChange={(e) => act.run(() => saveShotSettingsAction({ first_look: e.target.checked }))}
              />
              We&apos;re doing a first look
            </label>
            <button type="button" className="text-cyan-700 underline" onClick={() => setPacksOpen(true)}>
              Add traditions{data.settings.packs.length ? ` (${data.settings.packs.length} on)` : ""}
            </button>
            {data.suggested.length > 0 && (
              <span className="text-xs text-gray-600">
                Suggested from your website: {data.suggested.map((k) => PACKS.find((p) => p.key === k)?.name).join(", ")}
              </span>
            )}
          </div>
          {act.error && <p role="alert" className="text-sm text-red-600">{act.error}</p>}
        </section>

        {grouped.length === 0 && (
          <p className={clsx(panelClasses, "p-6 text-center text-sm text-gray-600")}>No shots match this filter.</p>
        )}

        {grouped.map(({ group, shots }) => (
          <section key={group.key} className={clsx(panelClasses, "p-5")} aria-labelledby={`g-${group.key}`}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 id={`g-${group.key}`} className="font-display text-lg font-semibold">{group.label}</h2>
              <span className="text-xs text-gray-500">{shots.length}</span>
            </div>
            {group.key === "family_formals" && <PointPerson value={data.settings.pointPerson} />}
            <ol className="mt-2 divide-y divide-gray-100">
              {shots.map((s, i) => (
                <li key={s.id} className="flex gap-3 py-3">
                  {group.key === "family_formals" && <span className="w-5 shrink-0 text-right text-sm font-semibold tabular-nums">{i + 1}.</span>}
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-medium">{s.description}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className={clsx("rounded-full px-2 py-0.5 font-semibold", PRIORITY_BADGE[s.priority])}>{PRIORITY[s.priority]}</span>
                      <span className="rounded-full bg-violet-50 px-2 py-0.5 text-violet-800">{s.media === "both" ? "Photo + Video" : MEDIA[s.media]}</span>
                      {s.people.map((p) => (
                        <span key={p} className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-700">{p}</span>
                      ))}
                      {s.notes && <span title={s.notes} aria-label="Has notes" className="text-gray-500">📝</span>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-start gap-2 text-xs">
                    {filter === "all" && (
                      <>
                        <button type="button" aria-label="Move up" disabled={i === 0 || act.pending} className="text-gray-500 disabled:opacity-30" onClick={() => act.run(() => moveShotAction({ id: s.id, direction: "up" }))}>↑</button>
                        <button type="button" aria-label="Move down" disabled={i === shots.length - 1 || act.pending} className="text-gray-500 disabled:opacity-30" onClick={() => act.run(() => moveShotAction({ id: s.id, direction: "down" }))}>↓</button>
                      </>
                    )}
                    <button type="button" className="text-cyan-700 underline" onClick={() => setEditing(s)}>Edit</button>
                    <button type="button" className="text-gray-500 underline" disabled={act.pending} onClick={() => remove(s)}>
                      {s.template_key ? "Hide" : "Delete"}
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}

        {hidden.length > 0 && (
          <section className={clsx(panelClasses, "p-4 text-sm")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button type="button" className="text-cyan-700 underline" onClick={() => setShowHidden(!showHidden)}>
                {showHidden ? "Hide" : "Show"} hidden starter shots ({hidden.length})
              </button>
              <button type="button" className="text-xs text-gray-500 underline" disabled={act.pending} onClick={() => act.run(() => resetShotStarterAction(), undefined, "Starter shots are back.")}>
                Reset to starter list
              </button>
            </div>
            {showHidden && (
              <ul className="mt-2 space-y-1">
                {hidden.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2">
                    <span className="text-gray-600">{groupLabel(s.group_key)}: {s.description}</span>
                    <button type="button" className="shrink-0 text-xs text-cyan-700 underline" onClick={() => act.run(() => setShotHiddenAction({ id: s.id, hidden: false }))}>
                      Show again
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {act.notice && <p className="mt-1 text-xs text-emerald-700">{act.notice}</p>}
          </section>
        )}
      </div>

      <aside className="space-y-4">
        <ShareVendors vendors={data.vendors} />
        <ShareLink token={data.settings.shareToken} baseUrl={baseUrl} names={data.partnerNames} />
      </aside>

      <ShotDialog
        key={editing === "new" ? "new" : (editing?.id ?? "closed")}
        open={editing !== null}
        shot={editing === "new" ? null : editing}
        groups={groups}
        people={data.people}
        onClose={() => setEditing(null)}
      />
      <PacksDialog open={packsOpen} on={data.settings.packs} suggested={data.suggested} onClose={() => setPacksOpen(false)} />
      {confirmDialog}
    </div>
  );
}

function PointPerson({ value }: { value: string | null }) {
  const act = useAction();
  const [v, setV] = useState(value ?? "");
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        act.run(() => saveShotSettingsAction({ formals_point_person: v }), undefined, "Saved.");
      }}
    >
      <label className="min-w-0 flex-1 text-sm">
        <span className={labelClasses}>Point person</span>
        <input maxLength={120} value={v} onChange={(e) => setV(e.target.value)} className={fieldClasses} placeholder="Someone who knows the family and can gather people" />
      </label>
      <Button type="submit" variant="outline" color="gray" disabled={act.pending}>Save</Button>
      {act.notice && <span className="text-xs text-emerald-700">{act.notice}</span>}
      {act.error && <span role="alert" className="text-xs text-red-600">{act.error}</span>}
    </form>
  );
}

function ShotDialog({
  open,
  shot,
  groups,
  people,
  onClose,
}: {
  open: boolean;
  shot: Shot | null;
  groups: { key: string; label: string }[];
  people: Person[];
  onClose: () => void;
}) {
  const ref = useDialog(open);
  const act = useAction();
  const [f, setF] = useState({
    group_key: shot?.group_key ?? groups[0]?.key ?? "getting_ready",
    description: shot?.description ?? "",
    priority: (shot?.priority ?? "important") as Priority,
    media: (shot?.media ?? "both") as Media,
    notes: shot?.notes ?? "",
    people: shot?.people ?? ([] as string[]),
  });
  const [who, setWho] = useState("");
  const addPerson = () => {
    const n = who.trim();
    if (n && !f.people.includes(n) && f.people.length < 20) setF({ ...f, people: [...f.people, n] });
    setWho("");
  };
  const byName = new Map(people.map((p) => [p.name, p]));

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="shot-dialog-title"
      className={dialogClasses}
    >
      <form
        className="flex max-h-[90vh] flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          act.run(
            () =>
              saveShotAction({
                id: shot?.id,
                group_key: f.group_key,
                description: f.description,
                priority: f.priority,
                media: f.media,
                notes: f.notes,
                people: f.people.map((name) => {
                  const p = byName.get(name);
                  return { name, guest_id: p?.kind === "guest" ? p.id : null, party_member_id: p?.kind === "party" ? p.id : null };
                }),
              }),
            onClose
          );
        }}
      >
        <div className="flex items-start justify-between gap-2 border-b border-gray-100 p-5">
          <div>
            <h2 id="shot-dialog-title" className="text-lg font-semibold">{shot ? "Edit photo shot" : "Add photo shot"}</h2>
            <p className="text-sm text-gray-600">{shot ? "Update shot details" : "Add a new shot to your list"}</p>
          </div>
          <button type="button" aria-label="Close" className="text-gray-500 hover:text-gray-800" onClick={onClose}>✕</button>
        </div>
        <div className="space-y-4 overflow-y-auto p-5">
          <label className="block">
            <span className={labelClasses}>Category</span>
            <select value={f.group_key} onChange={(e) => setF({ ...f, group_key: e.target.value })} className={fieldClasses}>
              {groups.map((g) => (
                <option key={g.key} value={g.key}>{g.label}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelClasses}>Shot description *</span>
            <textarea
              required
              rows={3}
              maxLength={200}
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
              className={fieldClasses}
              placeholder="Describe the shot you want…"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelClasses}>Priority</span>
              <select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })} className={fieldClasses}>
                {(Object.keys(PRIORITY) as Priority[]).map((p) => (
                  <option key={p} value={p}>{PRIORITY[p]}</option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend className={labelClasses}>For</legend>
              <div className="flex gap-2">
                {(Object.keys(MEDIA) as Media[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={f.media === m}
                    onClick={() => setF({ ...f, media: m })}
                    className={clsx(
                      "flex-1 rounded-lg border px-3 py-2 text-sm",
                      f.media === m ? "border-cyan-700 bg-cyan-700 text-white" : "border-gray-300 text-gray-700 hover:border-gray-400"
                    )}
                  >
                    {MEDIA[m]}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
          <div>
            <span className={labelClasses}>People in the shot</span>
            {f.people.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-1.5">
                {f.people.map((p) => (
                  <span key={p} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-800">
                    {p}
                    <button type="button" aria-label={`Remove ${p}`} onClick={() => setF({ ...f, people: f.people.filter((x) => x !== p) })}>✕</button>
                  </span>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <input
                list="shot-people"
                maxLength={120}
                value={who}
                onChange={(e) => setWho(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addPerson();
                  }
                }}
                className={fieldClasses}
                placeholder="Pick from your wedding party and guests, or type a name"
                aria-label="Add a person"
              />
              <Button type="button" variant="outline" color="gray" onClick={addPerson}>Add</Button>
            </div>
            <datalist id="shot-people">
              {people.map((p) => (
                <option key={`${p.kind}-${p.id}`} value={p.name}>{p.note}</option>
              ))}
            </datalist>
          </div>
          <label className="block">
            <span className={labelClasses}>Notes for the photographer</span>
            <textarea
              rows={2}
              maxLength={500}
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
              className={fieldClasses}
              placeholder="e.g. Grandma uses a wheelchair, keep her seated"
            />
          </label>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-gray-100 p-5">
          {act.error && <p role="alert" className="mr-auto text-sm text-red-600">{act.error}</p>}
          <Button type="button" variant="outline" color="gray" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={act.pending}>{shot ? "Update shot" : "Save shot"}</Button>
        </div>
      </form>
    </dialog>
  );
}

function PacksDialog({ open, on, suggested, onClose }: { open: boolean; on: string[]; suggested: string[]; onClose: () => void }) {
  const ref = useDialog(open);
  const act = useAction();
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-labelledby="packs-title" className={dialogClasses}>
      <div className="flex max-h-[90vh] flex-col">
        <div className="flex items-start justify-between gap-2 border-b border-gray-100 p-5">
          <div>
            <h2 id="packs-title" className="text-lg font-semibold">Add traditions</h2>
            <p className="text-sm text-gray-600">Each one adds its own moments to your list, in day order. Turning one off hides its shots and keeps your edits.</p>
          </div>
          <button type="button" aria-label="Close" className="text-gray-500 hover:text-gray-800" onClick={onClose}>✕</button>
        </div>
        <ul className="divide-y divide-gray-100 overflow-y-auto p-5">
          {PACKS.map((p) => {
            const isOn = on.includes(p.key);
            return (
              <li key={p.key} className="flex items-start justify-between gap-3 py-3">
                <div className="text-sm">
                  <p className="font-medium">
                    {p.name}
                    {suggested.includes(p.key) && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">Suggested</span>}
                  </p>
                  <p className={hintClasses}>{p.blurb}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  look={isOn ? "outline" : "primary"}
                  disabled={act.pending}
                  onClick={() => act.run(() => setShotPackAction({ key: p.key, on: !isOn }))}
                >
                  {isOn ? "Turn off" : "Add"}
                </Button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-end gap-2 border-t border-gray-100 p-5">
          {act.error && <p role="alert" className="mr-auto text-sm text-red-600">{act.error}</p>}
          <Button type="button" onClick={onClose}>Done</Button>
        </div>
      </div>
    </dialog>
  );
}

function ShareVendors({ vendors }: { vendors: ShotListData["vendors"] }) {
  const act = useAction();
  return (
    <section className={clsx(panelClasses, "p-5")}>
      <h2 className="font-semibold">Share with my photographer / videographer</h2>
      <p className="mt-1 text-xs text-gray-500">They see it in your conversation and can download the PDF or email it to their team.</p>
      {vendors.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600">Photographers and videographers you message on Knotly show up here.</p>
      ) : (
        <ul className="mt-3 space-y-2 text-sm">
          {vendors.map((v) => (
            <li key={v.vendor_id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                {v.name}
                <span className="text-xs text-gray-500"> · {v.category}</span>
              </span>
              <Button
                type="button"
                size="sm"
                look={v.shared ? "outline" : "primary"}
                disabled={act.pending}
                onClick={() => act.run(() => setShotShareAction({ vendor_id: v.vendor_id, on: !v.shared }))}
              >
                {v.shared ? "Shared ✓" : "Share"}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {act.error && <p role="alert" className="mt-2 text-xs text-red-600">{act.error}</p>}
    </section>
  );
}

function ShareLink({ token, baseUrl, names }: { token: string | null; baseUrl: string; names: string | null }) {
  const reset = useAction();
  const [confirm, confirmDialog] = useConfirm();
  const [copied, setCopied] = useState(false);
  if (!token) return null;
  const url = `${baseUrl.replace(/\/$/, "")}/s/${token}`;
  const subject = encodeURIComponent(`Photo shot list${names ? ` for ${names}` : ""}`);
  const body = encodeURIComponent(`Here's our photo shot list. You can view or download it as a PDF here:\n\n${url}\n`);
  return (
    <section className={clsx(panelClasses, "space-y-2 p-5 text-sm")}>
      <h2 className="font-semibold">Share link</h2>
      <input readOnly value={url} aria-label="Share link" className={fieldClasses} onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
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
        <Button href={`mailto:?subject=${subject}&body=${body}`} size="sm" variant="outline" color="gray">Email list</Button>
        <button
          type="button"
          className="text-xs text-gray-500 underline"
          disabled={reset.pending}
          onClick={async () => {
            const ok = await confirm({ title: "Make a new link?", message: "The old link will stop working.", confirmLabel: "Make new link" });
            if (ok) reset.run(() => resetShotListLinkAction(), undefined, "New link made.");
          }}
        >
          Reset link
        </button>
      </div>
      <p className="text-xs text-gray-500">
        Anyone with the link sees your shots, people and notes. Hidden shots stay out.
        {reset.notice && <span className="ml-1 text-emerald-700">{reset.notice}</span>}
        {reset.error && <span className="ml-1 text-red-600">{reset.error}</span>}
      </p>
      {confirmDialog}
    </section>
  );
}
