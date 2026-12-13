// src/components/admin/MetroAdmin.tsx — metro areas, master/detail (metro-areas-spec.md).
// The table shows only what you scan for: name, vendors, weddings, status. Click a row (or
// "Add metro area") to open its details in a popup, where it can be edited and switched off/on.
"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import PlaceInput, { type PickedPlace } from "@/components/ui/PlaceInput";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { saveMetroAction, setMetroActiveAction, setMetroCoverageAction } from "@/app/admin/actions";
import { buttonClasses, checkClasses, fieldClasses, hintClasses, inlineLabelClasses, labelClasses, panelClasses } from "@/components/ui/fields";

export type MetroAdminRow = {
  slug: string;
  name: string;
  state: string;
  label: string;
  covers: string[];
  active: boolean;
  radiusMiles: number;
  sortOrder: number;
  updatedAt: string | null;
  vendors: number;
  projects: number;
  listingLive: boolean;
  /** Vendors paying for this metro as a coverage area (vendor-coverage-areas-spec.md). */
  paidVendors: number;
  coverageEnabled: boolean;
};

const blankPlace: PickedPlace = { placeId: null, text: "", sessionToken: null };

/** "Columbia, SC, USA" from the picker → "columbia-sc". */
const suggestSlug = (text: string) => {
  const [city, rest] = text.split(",").map((s) => s.trim());
  const st = rest?.split(" ")[0] ?? "";
  return `${city ?? ""}-${st}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function StatusPill({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        active ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-600"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-gray-400"}`} aria-hidden="true" />
      {active ? "On" : "Off"}
    </span>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-gray-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-gray-900">{children}</dd>
    </div>
  );
}

/** The popup: facts about the metro on top, the edit form below, switch off/on in the footer. */
function MetroDialog({
  row,
  open,
  launchStates,
  onClose,
  onDone,
}: {
  row: MetroAdminRow | null;
  open: boolean;
  launchStates: string[];
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [center, setCenter] = useState<PickedPlace>(blankPlace);
  const [label, setLabel] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [covers, setCovers] = useState("");
  const [radius, setRadius] = useState("60");
  const [sort, setSort] = useState("100");
  const [active, setActive] = useState(true);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [confirm, confirmDialog] = useConfirm();

  // Open/close the native dialog and load the row's values each time it opens.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setCenter(row ? { ...blankPlace, text: `${row.name}, ${row.state}` } : blankPlace);
      setLabel(row?.label ?? "");
      setSlug(row?.slug ?? "");
      setSlugTouched(false);
      setCovers((row?.covers ?? []).join(", "));
      setRadius(String(row?.radiusMiles ?? 60));
      setSort(String(row?.sortOrder ?? 100));
      setActive(row?.active ?? true);
      setError("");
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open, row]);

  const pickCenter = (p: PickedPlace) => {
    setCenter(p);
    if (!row && p.placeId) {
      if (!label.trim()) setLabel(p.text.split(",").slice(0, 2).join(",").trim().slice(0, 40));
      if (!slugTouched) setSlug(suggestSlug(p.text));
    }
  };

  const save = () => {
    setError("");
    const towns = covers
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    start(async () => {
      const r = await saveMetroAction({
        existingSlug: row?.slug,
        centerPlaceId: center.placeId,
        placesSession: center.sessionToken,
        slug: row ? undefined : slug || undefined,
        label,
        covers: towns,
        radiusMiles: Number(radius),
        sortOrder: Number(sort),
        active,
      });
      if (!r.ok) return setError(r.error);
      onDone(
        r.keptOff
          ? `Saved ${label}. It's outside the launch area (${launchStates.join(", ")}), so it's switched off. Turn it on when you're ready.`
          : `Saved ${label}.`
      );
    });
  };

  const toggle = async () => {
    if (!row) return;
    if (
      row.active &&
      !(await confirm({
        title: `Switch off ${row.label}?`,
        message: (
          <>
            It has {plural(row.vendors, "vendor")} and {plural(row.projects, "wedding")}. They keep it, but no one new can pick it, and
            its listing pages leave search. You can turn it back on any time.
            {row.paidVendors > 0 && (
              <>
                {" "}
                {plural(row.paidVendors, "vendor")} pay for it as a coverage area: each keeps it until their billing period ends, then it
                drops off. No credits.
              </>
            )}
          </>
        ),
        confirmLabel: "Switch off",
        tone: "danger",
      }))
    )
      return;
    setError("");
    start(async () => {
      const r = await setMetroActiveAction(row.slug, !row.active);
      if (!r.ok) return setError(r.error);
      onDone(`${row.label} is ${row.active ? "switched off" : "on"}.`);
    });
  };

  const toggleCoverage = async () => {
    if (!row) return;
    if (
      row.coverageEnabled &&
      !(await confirm({
        title: `Stop offering ${row.label} as coverage?`,
        message:
          row.paidVendors > 0
            ? `${plural(row.paidVendors, "vendor")} pay for it. Each keeps it until their billing period ends, then it drops off. No credits. They'll get an email.`
            : "Vendors won't be able to add it as a coverage area. The metro itself stays on.",
        confirmLabel: "Stop offering",
        tone: "danger",
      }))
    )
      return;
    setError("");
    start(async () => {
      const r = await setMetroCoverageAction(row.slug, !row.coverageEnabled);
      if (!r.ok) return setError(r.error);
      onDone(`${row.label} is ${row.coverageEnabled ? "no longer offered" : "offered"} as a paid coverage area.`);
    });
  };

  const outside = row ? !launchStates.includes(row.state) : false;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="metro-dialog-title"
      className="m-auto w-full max-w-2xl rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40"
    >
      <form
        className="flex max-h-[90vh] flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-5">
          <div>
            <div className="flex items-center gap-3">
              <h2 id="metro-dialog-title" className="text-lg font-semibold">
                {row ? row.label : "Add a metro area"}
              </h2>
              {row && <StatusPill active={row.active} />}
            </div>
            <p className="mt-1 text-sm text-gray-600">
              {row ? `Center: ${row.name}, ${row.state}${outside ? " · outside launch area" : ""}` : "Pick the center city, then name it the way couples and vendors should see it."}
            </p>
          </div>
          <button type="button" aria-label="Close" className="rounded-md p-2.5 text-gray-500 hover:bg-gray-100" onClick={onClose}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto px-6 py-5">
          {/* Details (read-only) */}
          {row && (
            <dl className="grid grid-cols-2 gap-4 rounded-xl bg-gray-50 p-4 sm:grid-cols-4">
              <Fact label="Vendors">{row.vendors}</Fact>
              <Fact label="Weddings">{row.projects}</Fact>
              <Fact label="In search">{row.listingLive ? "Yes" : "No"}</Fact>
              <Fact label="Updated">{row.updatedAt ? new Date(row.updatedAt).toLocaleDateString() : "—"}</Fact>
              <div className="col-span-2 sm:col-span-4">
                <Fact label="Public URL">
                  <a className="font-mono text-xs text-cyan-700 underline" href={`/wedding-vendors/${row.slug}`} target="_blank" rel="noreferrer">
                    /wedding-vendors/{row.slug}
                  </a>
                </Fact>
              </div>
            </dl>
          )}

          {/* Edit form */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClasses} htmlFor="metro-center">
                Center city
              </label>
              <PlaceInput id="metro-center" kind="city" value={center} onChange={pickCenter} placeholder="e.g. Columbia, SC" />
              <p className={hintClasses}>{row ? "Pick a new city only to move the center." : "Distance for listings is measured from here."}</p>
            </div>
            <label className="block">
              <span className={labelClasses}>Name in the dropdown</span>
              <input className={fieldClasses} value={label} maxLength={40} required onChange={(e) => setLabel(e.target.value)} placeholder="Columbia, SC" />
              <span className={hintClasses}>Shown exactly as typed.</span>
            </label>
            <label className="block">
              <span className={labelClasses}>Slug</span>
              <input
                className={fieldClasses}
                value={slug}
                disabled={!!row}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value.toLowerCase());
                }}
                placeholder="columbia-sc"
              />
              <span className={hintClasses}>{row ? "Can't change: it's in public URLs." : "Used in public URLs. Can't change later."}</span>
            </label>
            <label className="block sm:col-span-2">
              <span className={labelClasses}>Towns it covers (optional)</span>
              <input className={fieldClasses} value={covers} onChange={(e) => setCovers(e.target.value)} placeholder="Columbia, Lexington, Irmo, Cayce" />
              <span className={hintClasses}>Comma-separated, up to 12. Shown under the Metro Area dropdown.</span>
            </label>
            <label className="block">
              <span className={labelClasses}>Radius (miles)</span>
              <input className={fieldClasses} inputMode="numeric" value={radius} onChange={(e) => setRadius(e.target.value)} />
            </label>
            <label className="block">
              <span className={labelClasses}>Sort order</span>
              <input className={fieldClasses} inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} />
              <span className={hintClasses}>Lower comes first in the dropdown.</span>
            </label>
            {!row && (
              <label className={`${inlineLabelClasses} sm:col-span-2`}>
                <input type="checkbox" className={checkClasses} checked={active} onChange={(e) => setActive(e.target.checked)} />
                Offer it to couples and vendors right away
              </label>
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-6 py-4">
          <div>
            {row && (
              <button type="button" disabled={pending} onClick={toggle} className={buttonClasses("ghost", "md")}>
                {row.active ? "Switch off" : "Turn on"}
              </button>
            )}
            {row && (
              <button type="button" disabled={pending} onClick={toggleCoverage} className={buttonClasses("ghost", "md")}>
                {row.coverageEnabled ? "Stop offering as coverage" : "Offer as paid coverage"}
              </button>
            )}
          </div>
          <div className="flex gap-3">
            <button type="button" disabled={pending} className={buttonClasses("ghost", "md")} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
              {pending ? "Saving…" : row ? "Save changes" : "Add metro"}
            </button>
          </div>
        </div>
      </form>
      {confirmDialog}
    </dialog>
  );
}

export default function MetroAdmin({ rows, launchStates }: { rows: MetroAdminRow[]; launchStates: string[] }) {
  // null = closed, "new" = adding, otherwise the slug being viewed.
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const selected = openSlug && openSlug !== "new" ? rows.find((r) => r.slug === openSlug) ?? null : null;

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={buttonClasses("primary", "md")}
          onClick={() => {
            setMsg("");
            setOpenSlug("new");
          }}
        >
          Add metro area
        </button>
        {msg && (
          <p role="status" className="text-sm text-emerald-700">
            {msg}
          </p>
        )}
      </div>

      <div className={`${panelClasses} mt-6 overflow-hidden`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-5 py-3 font-medium">Metro area</th>
              <th className="px-5 py-3 text-right font-medium">Vendors</th>
              <th className="px-5 py-3 text-right font-medium">Weddings</th>
              <th className="px-5 py-3 text-right font-medium">Paid vendors</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="w-10 px-5 py-3">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr
                key={r.slug}
                onClick={() => {
                  setMsg("");
                  setOpenSlug(r.slug);
                }}
                className={`cursor-pointer hover:bg-gray-50 ${r.active ? "" : "text-gray-500"}`}
              >
                <td className="px-5 py-3.5">
                  <button
                    type="button"
                    className="text-left font-medium text-gray-900 hover:underline focus:outline-none focus-visible:underline"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMsg("");
                      setOpenSlug(r.slug);
                    }}
                  >
                    {r.label}
                  </button>
                </td>
                <td className="px-5 py-3.5 text-right tabular-nums">{r.vendors}</td>
                <td className="px-5 py-3.5 text-right tabular-nums">{r.projects}</td>
                <td className="px-5 py-3.5 text-right tabular-nums">
                  {r.coverageEnabled ? r.paidVendors : <span title="Not offered as paid coverage">–</span>}
                </td>
                <td className="px-5 py-3.5">
                  <StatusPill active={r.active} />
                </td>
                <td className="px-5 py-3.5 text-gray-400" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-gray-500">
                  No metro areas yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <MetroDialog
        row={selected}
        open={openSlug !== null}
        launchStates={launchStates}
        onClose={() => setOpenSlug(null)}
        onDone={(m) => {
          setOpenSlug(null);
          setMsg(m);
        }}
      />
    </div>
  );
}
