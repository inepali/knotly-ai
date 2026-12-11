// src/components/admin/traditions/PackEditor.tsx — one tradition pack: its details, its events,
// "Our traditions" explainers and FAQs, and the review flow (Draft → In review → Published).
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  moveItemAction,
  publishPackAction,
  saveItemAction,
  savePackAction,
  sendForReviewAction,
  setItemArchivedAction,
  setPackArchivedAction,
} from "@/app/admin/traditions/actions";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { buttonClasses, checkClasses, fieldClasses, hintClasses, inlineLabelClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import type { ItemKind, PackItem, PackStatus } from "@/lib/tradition-pack-admin";
import { PackStatusPill } from "./PackStatusPill";

type PackInfo = {
  key: string;
  name: string;
  description: string;
  status: PackStatus;
  live: boolean;
  reviewer: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  publishedAt: string | null;
};
type Category = { slug: string; name: string };

const KIND: Record<ItemKind, { title: string; one: string; hint: string }> = {
  event: { title: "Events", one: "event", hint: "Added to the couple's schedule, which they then date and place." },
  explainer: { title: "Our traditions", one: "explanation", hint: "Short explanations guests read in the “Our traditions” section." },
  faq: { title: "FAQs", one: "question", hint: "Added to the couple's FAQ. They can edit or remove any of them." },
};

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD in local time
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "");

type Run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>, done?: string) => void;

function ItemDialog({
  open,
  packKey,
  kind,
  item,
  categories,
  onClose,
  run,
}: {
  open: boolean;
  packKey: string;
  kind: ItemKind;
  item: PackItem | null;
  categories: Category[];
  onClose: () => void;
  run: Run;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(item?.title ?? "");
  const [body, setBody] = useState(item?.body ?? "");
  const [dress, setDress] = useState(item?.dress_code ?? "");
  const [vis, setVis] = useState<"everyone" | "invited">(item?.default_visibility ?? "everyone");
  const [cats, setCats] = useState<string[]>(item?.vendor_categories ?? []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  const isEvent = kind === "event";
  const isFaq = kind === "faq";
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="item-title" className="m-auto w-full max-w-lg rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () =>
              saveItemAction({
                packKey,
                id: item?.id,
                kind,
                title,
                body,
                dressCode: isEvent ? dress : undefined,
                defaultVisibility: isEvent ? vis : "everyone",
                vendorCategories: isEvent ? cats : [],
              }),
            item ? "Saved." : "Added."
          );
          onClose();
        }}
      >
        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-6 pt-6 pb-2">
          <h2 id="item-title" className="text-lg font-semibold text-gray-900">
            {item ? `Edit ${KIND[kind].one}` : { event: "Add an event", explainer: "Add an explanation", faq: "Add a question" }[kind]}
          </h2>
          <div>
            <label htmlFor="it-title" className={labelClasses}>
              {isFaq ? "Question" : isEvent ? "Event name" : "Title"}
            </label>
            <input id="it-title" className={fieldClasses} value={title} maxLength={120} required autoFocus onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label htmlFor="it-body" className={labelClasses}>
              {isFaq ? "Answer" : isEvent ? "What happens (shown under the event)" : "Explanation"}
            </label>
            <textarea id="it-body" rows={5} className={fieldClasses} value={body} maxLength={1000} required={isFaq} onChange={(e) => setBody(e.target.value)} />
            <p className={hintClasses}>{body.length}/1000. Warm and plain: say &ldquo;many families&rdquo;, not &ldquo;all&rdquo;.</p>
          </div>
          {isEvent && (
            <>
              <div>
                <label htmlFor="it-dress" className={labelClasses}>
                  Suggested dress code
                </label>
                <input id="it-dress" className={fieldClasses} value={dress} maxLength={200} placeholder="Bright colors; yellow is traditional" onChange={(e) => setDress(e.target.value)} />
              </div>
              <fieldset>
                <legend className={labelClasses}>Who sees it on the site, by default</legend>
                <label className={inlineLabelClasses}>
                  <input type="radio" className={checkClasses} checked={vis === "everyone"} onChange={() => setVis("everyone")} />
                  Every guest
                </label>
                <label className={`${inlineLabelClasses} mt-1`}>
                  <input type="radio" className={checkClasses} checked={vis === "invited"} onChange={() => setVis("invited")} />
                  Only guests invited to it (e.g. a family-only Mehndi)
                </label>
                <p className={hintClasses}>The couple can change this for their own wedding.</p>
              </fieldset>
              <fieldset>
                <legend className={labelClasses}>Vendors to suggest for it (up to 6)</legend>
                <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-gray-200 p-2">
                  {categories.map((c) => (
                    <label key={c.slug} className={inlineLabelClasses}>
                      <input
                        type="checkbox"
                        className={checkClasses}
                        checked={cats.includes(c.slug)}
                        disabled={!cats.includes(c.slug) && cats.length >= 6}
                        onChange={(e) => setCats(e.target.checked ? [...cats, c.slug] : cats.filter((x) => x !== c.slug))}
                      />
                      {c.name}
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
          <button type="button" className={buttonClasses("ghost", "md")} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={buttonClasses("primary", "md")}>
            {item ? "Save" : "Add"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function ItemList({
  kind,
  items,
  categories,
  disabled,
  onEdit,
  onAdd,
  run,
}: {
  kind: ItemKind;
  items: PackItem[];
  categories: Category[];
  disabled: boolean;
  onEdit: (i: PackItem) => void;
  onAdd: () => void;
  run: Run;
}) {
  const [showArchived, setShowArchived] = useState(false);
  const active = items.filter((i) => !i.archived);
  const archived = items.filter((i) => i.archived);
  const catName = (s: string) => categories.find((c) => c.slug === s)?.name ?? s;
  return (
    <section className={`${panelClasses} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">
            {KIND[kind].title} <span className="font-normal text-gray-500">({active.length})</span>
          </h2>
          <p className="text-xs text-gray-600">{KIND[kind].hint}</p>
        </div>
        <button type="button" className={buttonClasses("outline", "sm")} disabled={disabled} onClick={onAdd}>
          Add {KIND[kind].one}
        </button>
      </div>
      <ul className="mt-3 divide-y divide-gray-100">
        {active.map((it, n) => (
          <li key={it.id} className="flex flex-wrap items-start gap-2 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium text-gray-900">{it.title}</p>
              {it.body && <p className="mt-0.5 line-clamp-2 text-sm text-gray-600">{it.body}</p>}
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
                <span className="font-mono">{it.item_key}</span>
                {kind === "event" && it.default_visibility === "invited" && <span className="text-amber-800">Invited guests only</span>}
                {kind === "event" && it.dress_code && <span>Dress: {it.dress_code}</span>}
                {kind === "event" && it.vendor_categories.length > 0 && <span>Vendors: {it.vendor_categories.map(catName).join(", ")}</span>}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={`Move ${it.title} up`}
                className="inline-flex size-9 items-center justify-center rounded-md hover:bg-gray-100 disabled:opacity-30"
                disabled={disabled || n === 0}
                onClick={() => run(() => moveItemAction({ packKey: it.pack_key, id: it.id, by: -1 }))}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={`Move ${it.title} down`}
                className="inline-flex size-9 items-center justify-center rounded-md hover:bg-gray-100 disabled:opacity-30"
                disabled={disabled || n === active.length - 1}
                onClick={() => run(() => moveItemAction({ packKey: it.pack_key, id: it.id, by: 1 }))}
              >
                ↓
              </button>
              <button type="button" className={buttonClasses("ghost", "sm")} disabled={disabled} onClick={() => onEdit(it)}>
                Edit
              </button>
              <button
                type="button"
                className={buttonClasses("ghost", "sm")}
                disabled={disabled}
                onClick={() => run(() => setItemArchivedAction({ packKey: it.pack_key, id: it.id, archived: true }), "Removed from the pack.")}
              >
                Remove
              </button>
            </div>
          </li>
        ))}
        {active.length === 0 && <li className="py-4 text-sm text-gray-500">None yet.</li>}
      </ul>
      {archived.length > 0 && (
        <div className="mt-2">
          <button type="button" className="text-xs text-cyan-700 underline" onClick={() => setShowArchived(!showArchived)}>
            {showArchived ? "Hide" : "Show"} removed ({archived.length})
          </button>
          {showArchived && (
            <ul className="mt-2 space-y-1">
              {archived.map((it) => (
                <li key={it.id} className="flex items-center gap-2 text-sm text-gray-500">
                  <span className="flex-1 line-through">{it.title}</span>
                  <button
                    type="button"
                    className={buttonClasses("ghost", "sm")}
                    disabled={disabled}
                    onClick={() => run(() => setItemArchivedAction({ packKey: it.pack_key, id: it.id, archived: false }), "Put back.")}
                  >
                    Put back
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

function ReviewPanel({ pack, itemCount, run, pending }: { pack: PackInfo; itemCount: number; run: Run; pending: boolean }) {
  const [reviewer, setReviewer] = useState("");
  const [on, setOn] = useState(today());
  const [note, setNote] = useState("");
  if (pack.status === "archived") return null;

  return (
    <section className={`${panelClasses} p-5`}>
      <h2 className="text-base font-semibold">Review</h2>
      {pack.live && (
        <p className="mt-1 text-sm text-gray-700">
          Live version reviewed by <strong>{pack.reviewer}</strong> on {day(pack.reviewedAt)}
          {pack.reviewNote && <span className="block text-xs text-gray-600">&ldquo;{pack.reviewNote}&rdquo;</span>}
        </p>
      )}
      {pack.status === "draft" && (
        <>
          <p className="mt-1 text-sm text-gray-600">
            When the content is ready, send it for review. Someone from this tradition should read every item before it goes live.
          </p>
          <button
            type="button"
            className={`${buttonClasses("primary", "md")} mt-3`}
            disabled={pending || itemCount === 0}
            onClick={() => run(() => sendForReviewAction(pack.key), "Sent for review.")}
          >
            Send for review
          </button>
          {itemCount === 0 && <p className={hintClasses}>Add at least one item first.</p>}
        </>
      )}
      {pack.status === "published" && <p className="mt-2 text-sm text-emerald-800">Live. Any edit sends it back for review; this version stays live until the new one is approved.</p>}
      {pack.status === "in_review" && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => publishPackAction({ key: pack.key, reviewer, reviewedOn: on, note }), "Reviewed and published.");
          }}
        >
          <p className="text-sm text-gray-600">
            {pack.live ? "These edits are waiting for review. " : ""}Record who reviewed the current content, then publish it.
          </p>
          <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
            <div>
              <label htmlFor="rv-name" className={labelClasses}>
                Reviewer&apos;s name
              </label>
              <input id="rv-name" className={fieldClasses} value={reviewer} maxLength={80} required onChange={(e) => setReviewer(e.target.value)} />
            </div>
            <div>
              <label htmlFor="rv-date" className={labelClasses}>
                Reviewed on
              </label>
              <input id="rv-date" type="date" className={fieldClasses} value={on} max={today()} required onChange={(e) => setOn(e.target.value)} />
            </div>
          </div>
          <div>
            <label htmlFor="rv-note" className={labelClasses}>
              Review note
            </label>
            <textarea
              id="rv-note"
              rows={2}
              className={fieldClasses}
              value={note}
              maxLength={1000}
              required
              placeholder="e.g. Read all items; North Indian customs; changed the Baraat wording."
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <button type="submit" className={buttonClasses("success", "md")} disabled={pending}>
            Mark reviewed and publish
          </button>
        </form>
      )}
    </section>
  );
}

export default function PackEditor({ pack, items, categories }: { pack: PackInfo; items: PackItem[]; categories: Category[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, confirmDialog] = useConfirm();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [name, setName] = useState(pack.name);
  const [description, setDescription] = useState(pack.description);
  const [dialog, setDialog] = useState<{ kind: ItemKind; item: PackItem | null } | null>(null);
  const archived = pack.status === "archived";

  const run: Run = (fn, done) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      if (done) setMsg({ ok: true, text: done });
      router.refresh();
    });

  const detailsChanged = name !== pack.name || description !== pack.description;

  const archive = async () => {
    const yes = await confirm(
      archived
        ? { title: `Restore ${pack.name}?`, message: "Templates can offer it again.", confirmLabel: "Restore" }
        : {
            title: `Archive ${pack.name}?`,
            message: "Templates can't offer it any more. Content couples already added to their sites stays.",
            confirmLabel: "Archive",
          }
    );
    if (yes) run(() => setPackArchivedAction(pack.key, !archived), archived ? "Restored." : "Archived.");
  };

  return (
    <div>
      <Link href="/admin/traditions" className="text-sm text-cyan-700 hover:underline">
        ← Tradition packs
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-semibold tracking-tight">{pack.name}</h1>
        <PackStatusPill status={pack.status} live={pack.live} />
        <span className="ml-auto">
          <button type="button" className={buttonClasses("outline", "sm")} disabled={pending} onClick={archive}>
            {archived ? "Restore from archive" : "Archive"}
          </button>
        </span>
      </div>
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-sm ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>
          {msg.text}
        </p>
      )}
      {archived && <p className="mt-3 rounded-lg bg-gray-100 p-3 text-sm text-gray-700">Archived: templates can&apos;t offer it. Restore it to edit.</p>}

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          <section className={`${panelClasses} p-5`}>
            <h2 className="text-base font-semibold">Details</h2>
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="pk-name" className={labelClasses}>
                  Name
                </label>
                <input id="pk-name" className={fieldClasses} value={name} maxLength={60} disabled={archived} onChange={(e) => setName(e.target.value)} />
              </div>
              <div>
                <label htmlFor="pk-desc" className={labelClasses}>
                  Description
                </label>
                <textarea
                  id="pk-desc"
                  rows={2}
                  className={fieldClasses}
                  value={description}
                  maxLength={300}
                  disabled={archived}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <p className={hintClasses}>
                  Key: <span className="font-mono">{pack.key}</span>
                </p>
              </div>
              <button
                type="button"
                className={buttonClasses("primary", "sm")}
                disabled={pending || archived || !detailsChanged}
                onClick={() => run(() => savePackAction({ key: pack.key, name, description }), "Saved.")}
              >
                Save details
              </button>
            </div>
          </section>
          {(["event", "explainer", "faq"] as ItemKind[]).map((k) => (
            <ItemList
              key={k}
              kind={k}
              items={items.filter((i) => i.kind === k)}
              categories={categories}
              disabled={pending || archived}
              onAdd={() => setDialog({ kind: k, item: null })}
              onEdit={(item) => setDialog({ kind: k, item })}
              run={run}
            />
          ))}
        </div>
        <div>
          <ReviewPanel pack={pack} itemCount={items.filter((i) => !i.archived).length} run={run} pending={pending} />
        </div>
      </div>

      {dialog && (
        <ItemDialog
          key={`${dialog.kind}-${dialog.item?.id ?? "new"}`}
          open
          packKey={pack.key}
          kind={dialog.kind}
          item={dialog.item}
          categories={categories}
          onClose={() => setDialog(null)}
          run={run}
        />
      )}
      {confirmDialog}
    </div>
  );
}
