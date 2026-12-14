// src/components/admin/PromoAdmin.tsx — Admin → Homepage promos (home-promos-spec.md).
// Master/detail like Metro areas: a short table (headline, template, kind, status, on/off), and a
// popup to add or edit with a live preview drawn by the same components as the home page.
"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { deletePromoAction, savePromoAction, setPromoActiveAction } from "@/app/admin/actions";
import { buttonClasses, checkClasses, fieldClasses, hintClasses, inlineLabelClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { PromoBlockView } from "@/components/home/HomePromos";
import {
  KIND_LABELS,
  MAX_BLOCKS,
  PROMO_KINDS,
  PROMO_TEMPLATES,
  TEMPLATE_LABELS,
  promoStatus,
  type HomePromo,
  type PromoKind,
  type PromoTemplate,
} from "@/lib/home-promos";
import { fillFounderTokens, type FounderSpots } from "@/lib/founders";

const TEMPLATE_HINTS: Record<PromoTemplate, string> = {
  bar: "One line across the page. Good for news.",
  spotlight: "Big headline with a promo code and countdown.",
  cards: "Up to 3 promos side by side, one card each.",
  big_number: "One large figure, like $0 or 50%.",
};

const STATUS_STYLE = {
  live: ["bg-emerald-50 text-emerald-700", "bg-emerald-500", "Live"],
  scheduled: ["bg-amber-50 text-amber-800", "bg-amber-500", "Scheduled"],
  ended: ["bg-gray-100 text-gray-600", "bg-gray-400", "Ended"],
  off: ["bg-gray-100 text-gray-600", "bg-gray-400", "Off"],
} as const;

function StatusPill({ p }: { p: HomePromo }) {
  const [cls, dot, label] = STATUS_STYLE[promoStatus(p)];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}

/** ISO → value for <input type="datetime-local"> in the admin's own time zone. */
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

type Draft = {
  template: PromoTemplate;
  kind: PromoKind;
  badge: string;
  headline: string;
  body: string;
  bigValue: string;
  promoCode: string;
  ctaLabel: string;
  ctaHref: string;
  startsAt: string;
  endsAt: string;
  showCountdown: boolean;
  dismissible: boolean;
  active: boolean;
  sortOrder: string;
};

const blank: Draft = {
  template: "bar",
  kind: "announcement",
  badge: "",
  headline: "",
  body: "",
  bigValue: "",
  promoCode: "",
  ctaLabel: "",
  ctaHref: "",
  startsAt: "",
  endsAt: "",
  showCountdown: false,
  dismissible: true,
  active: false,
  sortOrder: "100",
};

const fromRow = (p: HomePromo): Draft => ({
  template: p.template,
  kind: p.kind,
  badge: p.badge ?? "",
  headline: p.headline,
  body: p.body ?? "",
  bigValue: p.big_value ?? "",
  promoCode: p.promo_code ?? "",
  ctaLabel: p.cta_label ?? "",
  ctaHref: p.cta_href ?? "",
  startsAt: toLocalInput(p.starts_at),
  endsAt: toLocalInput(p.ends_at),
  showCountdown: p.show_countdown,
  dismissible: p.dismissible,
  active: p.active,
  sortOrder: String(p.sort_order),
});

/** The draft as a promo row, for the preview. */
const toPreview = (d: Draft, id: string, spots: FounderSpots): HomePromo => ({
  id,
  template: d.template,
  kind: d.kind,
  badge: fillFounderTokens(d.badge || null, spots),
  headline: fillFounderTokens(d.headline || "Your headline goes here", spots),
  body: fillFounderTokens(d.body || null, spots),
  big_value: d.bigValue || "$0",
  promo_code: d.template === "spotlight" ? d.promoCode || null : null,
  cta_label: d.ctaLabel && d.ctaHref ? fillFounderTokens(d.ctaLabel, spots) : null,
  cta_href: d.ctaLabel && d.ctaHref ? d.ctaHref : null,
  starts_at: null,
  ends_at: fromLocalInput(d.endsAt),
  show_countdown: d.template === "spotlight" && d.showCountdown && !!d.endsAt,
  dismissible: d.template === "bar" && d.dismissible,
  active: true,
  sort_order: 0,
  updated_at: null,
});

function PromoDialog({
  row,
  open,
  spots,
  onClose,
  onDone,
}: {
  row: HomePromo | null;
  open: boolean;
  spots: FounderSpots;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState<Draft>(blank);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [confirm, confirmDialog] = useConfirm();
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setD(row ? fromRow(row) : blank);
      setError("");
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open, row]);

  const preview = useMemo(() => toPreview(d, row?.id ?? "preview", spots), [d, row?.id, spots]);

  const save = () => {
    setError("");
    start(async () => {
      const r = await savePromoAction({
        id: row?.id,
        template: d.template,
        kind: d.kind,
        badge: d.badge,
        headline: d.headline,
        body: d.body,
        bigValue: d.bigValue,
        promoCode: d.promoCode,
        ctaLabel: d.ctaLabel,
        ctaHref: d.ctaHref,
        startsAt: fromLocalInput(d.startsAt),
        endsAt: fromLocalInput(d.endsAt),
        showCountdown: d.showCountdown,
        dismissible: d.dismissible,
        active: d.active,
        sortOrder: Number(d.sortOrder) || 0,
      });
      if (!r.ok) return setError(r.error);
      onDone(d.active ? `Saved. "${d.headline}" is on.` : `Saved "${d.headline}". It's off until you turn it on.`);
    });
  };

  const remove = async () => {
    if (!row) return;
    if (
      !(await confirm({
        title: "Delete this promo?",
        message: <>&ldquo;{row.headline}&rdquo; is removed for good. To hide it for now, switch it off instead.</>,
        confirmLabel: "Delete",
        tone: "danger",
      }))
    )
      return;
    start(async () => {
      const r = await deletePromoAction(row.id);
      if (!r.ok) return setError(r.error);
      onDone("Promo deleted.");
    });
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="promo-dialog-title"
      className="m-auto w-full max-w-4xl rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40"
    >
      <form
        className="flex max-h-[92vh] flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-5">
          <div>
            <div className="flex items-center gap-3">
              <h2 id="promo-dialog-title" className="text-lg font-semibold">
                {row ? "Edit promo" : "Add a homepage promo"}
              </h2>
              {row && <StatusPill p={row} />}
            </div>
            <p className="mt-1 text-sm text-gray-600">Shown above the hero on the For Vendors page (the home page until public release) while it&apos;s on and inside its dates.</p>
          </div>
          <button type="button" aria-label="Close" className="rounded-md p-2.5 text-gray-500 hover:bg-gray-100" onClick={onClose}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto px-6 py-5">
          {/* Template picker */}
          <fieldset>
            <legend className={labelClasses}>Template</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {PROMO_TEMPLATES.map((t) => (
                <label
                  key={t}
                  className={`cursor-pointer rounded-xl p-3 ring-1 transition ${d.template === t ? "bg-cyan-50 ring-2 ring-cyan-700" : "ring-gray-200 hover:bg-gray-50"}`}
                >
                  <input type="radio" name="template" value={t} className="sr-only" checked={d.template === t} onChange={() => set("template", t)} />
                  <span className="block text-sm font-semibold text-gray-900">{TEMPLATE_LABELS[t]}</span>
                  <span className="mt-0.5 block text-xs text-gray-600">{TEMPLATE_HINTS[t]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* Live preview */}
          <div>
            <p className={labelClasses}>Preview</p>
            <div className="rounded-xl bg-gray-50 p-4 ring-1 ring-gray-200">
              <PromoBlockView preview block={d.template === "cards" ? { kind: "cards", promos: [preview] } : { kind: "single", promo: preview }} />
            </div>
            {d.template === "cards" && <p className={hintClasses}>Each card is its own promo. Live card promos sit together in one row, up to 3.</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className={labelClasses}>Type</span>
              <select className={fieldClasses} value={d.kind} onChange={(e) => set("kind", e.target.value as PromoKind)}>
                {PROMO_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </select>
              <span className={hintClasses}>Sets the color and icon: cyan, green or rose.</span>
            </label>
            <label className="block">
              <span className={labelClasses}>Badge (optional)</span>
              <input className={fieldClasses} value={d.badge} maxLength={40} onChange={(e) => set("badge", e.target.value)} placeholder="Limited time · Vendors" />
              <span className={hintClasses}>Small label above the headline. Defaults to the type.</span>
            </label>
            <label className="block sm:col-span-2">
              <span className={labelClasses}>Headline</span>
              <input className={fieldClasses} value={d.headline} maxLength={90} required onChange={(e) => set("headline", e.target.value)} placeholder="Knotly is now live in Raleigh and Durham" />
            </label>
            <label className="block sm:col-span-2">
              <span className={labelClasses}>Supporting text (optional)</span>
              <textarea className={fieldClasses} rows={2} value={d.body} maxLength={220} onChange={(e) => set("body", e.target.value)} placeholder="One short line." />
              <span className={hintClasses}>
                Live counts: write <code>{"{founder_spots_left}"}</code> or <code>{"{founder_limit}"}</code> in any text (now {spots.left} of {spots.limit}). A promo using them hides itself when no Founder spots are left.
              </span>
            </label>

            {d.template === "big_number" && (
              <label className="block">
                <span className={labelClasses}>Big number</span>
                <input className={fieldClasses} value={d.bigValue} maxLength={10} required onChange={(e) => set("bigValue", e.target.value)} placeholder="$0, 50%, 2x" />
              </label>
            )}
            {d.template === "spotlight" && (
              <label className="block">
                <span className={labelClasses}>Promo code (optional)</span>
                <input className={fieldClasses} value={d.promoCode} maxLength={24} onChange={(e) => set("promoCode", e.target.value.toUpperCase())} placeholder="KNOT50" />
                <span className={hintClasses}>Display only. Letters, numbers, - and _.</span>
              </label>
            )}

            <label className="block">
              <span className={labelClasses}>Button label (optional)</span>
              <input className={fieldClasses} value={d.ctaLabel} maxLength={30} onChange={(e) => set("ctaLabel", e.target.value)} placeholder="Claim offer" />
            </label>
            <label className="block">
              <span className={labelClasses}>Button link</span>
              <input className={fieldClasses} value={d.ctaHref} onChange={(e) => set("ctaHref", e.target.value.trim())} placeholder="/for-vendors" />
              <span className={hintClasses}>A Knotly page (/for-vendors) or a full https:// link.</span>
            </label>

            <label className="block">
              <span className={labelClasses}>Starts (optional)</span>
              <input type="datetime-local" className={fieldClasses} value={d.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
              <span className={hintClasses}>Your time zone. Empty = as soon as it&apos;s on.</span>
            </label>
            <label className="block">
              <span className={labelClasses}>Ends (optional)</span>
              <input type="datetime-local" className={fieldClasses} value={d.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
              <span className={hintClasses}>Hides itself after this. Empty = until switched off.</span>
            </label>

            <label className="block">
              <span className={labelClasses}>Order</span>
              <input className={fieldClasses} inputMode="numeric" value={d.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
              <span className={hintClasses}>Lower shows first. Up to {MAX_BLOCKS} blocks show at once.</span>
            </label>
            <div className="flex flex-col justify-center gap-3">
              {d.template === "bar" && (
                <label className={inlineLabelClasses}>
                  <input type="checkbox" className={checkClasses} checked={d.dismissible} onChange={(e) => set("dismissible", e.target.checked)} />
                  Visitors can close it
                </label>
              )}
              {d.template === "spotlight" && (
                <label className={inlineLabelClasses}>
                  <input type="checkbox" className={checkClasses} checked={d.showCountdown} onChange={(e) => set("showCountdown", e.target.checked)} />
                  Show a countdown to the end date
                </label>
              )}
              <label className={inlineLabelClasses}>
                <input type="checkbox" className={checkClasses} checked={d.active} onChange={(e) => set("active", e.target.checked)} />
                On (show on the For Vendors page)
              </label>
            </div>
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-6 py-4">
          <div>
            {row && (
              <button type="button" disabled={pending} onClick={remove} className={buttonClasses("ghost", "md")}>
                Delete
              </button>
            )}
          </div>
          <div className="flex gap-3">
            <button type="button" disabled={pending} className={buttonClasses("ghost", "md")} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
              {pending ? "Saving…" : row ? "Save changes" : "Add promo"}
            </button>
          </div>
        </div>
      </form>
      {confirmDialog}
    </dialog>
  );
}

/** On/off switch in the table row. */
function ActiveSwitch({ p, onDone }: { p: HomePromo; onDone: (msg: string) => void }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={p.active}
      aria-label={p.active ? `Switch off ${p.headline}` : `Turn on ${p.headline}`}
      disabled={pending}
      onClick={(e) => {
        e.stopPropagation();
        start(async () => {
          const r = await setPromoActiveAction(p.id, !p.active);
          onDone(r.ok ? (p.active ? "Switched off." : "Turned on.") : r.error);
        });
      }}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 disabled:opacity-50 ${
        p.active ? "bg-cyan-700" : "bg-gray-300"
      }`}
    >
      <span className={`m-0.5 inline-block size-5 rounded-full bg-white shadow transition-transform ${p.active ? "translate-x-5" : ""}`} aria-hidden="true" />
    </button>
  );
}

export default function PromoAdmin({ rows, spots }: { rows: HomePromo[]; spots: FounderSpots | null }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const selected = openId && openId !== "new" ? rows.find((r) => r.id === openId) ?? null : null;
  const open = (id: string) => {
    setMsg("");
    setOpenId(id);
  };

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClasses("primary", "md")} onClick={() => open("new")}>
          Add promo
        </button>
        {msg && (
          <p role="status" className="text-sm text-emerald-700">
            {msg}
          </p>
        )}
      </div>

      <div className={`${panelClasses} mt-6 overflow-x-auto`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-5 py-3 font-medium">Headline</th>
              <th className="px-5 py-3 font-medium">Template</th>
              <th className="px-5 py-3 font-medium">Type</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">On</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.id} onClick={() => open(r.id)} className={`cursor-pointer hover:bg-gray-50 ${r.active ? "" : "text-gray-500"}`}>
                <td className="px-5 py-3.5">
                  <button
                    type="button"
                    className="text-left font-medium text-gray-900 hover:underline focus:outline-none focus-visible:underline"
                    onClick={(e) => {
                      e.stopPropagation();
                      open(r.id);
                    }}
                  >
                    {r.headline}
                  </button>
                  {r.ends_at && <span className="block text-xs text-gray-500">Ends {new Date(r.ends_at).toLocaleString()}</span>}
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap">{TEMPLATE_LABELS[r.template].split(" (")[0]}</td>
                <td className="px-5 py-3.5">{KIND_LABELS[r.kind]}</td>
                <td className="px-5 py-3.5">
                  <StatusPill p={r} />
                </td>
                <td className="px-5 py-3.5">
                  <ActiveSwitch p={r} onDone={setMsg} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-gray-500">
                  No promos yet. Add one, preview it, and switch it on when it&apos;s ready.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <PromoDialog
        row={selected}
        open={openId !== null}
        spots={spots ?? { limit: 100, taken: 0, left: 100 }}
        onClose={() => setOpenId(null)}
        onDone={(m) => {
          setOpenId(null);
          setMsg(m);
        }}
      />
    </div>
  );
}
