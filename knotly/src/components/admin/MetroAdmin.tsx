// src/components/admin/MetroAdmin.tsx — list, add and edit metro areas (metro-areas-spec.md).
"use client";
import { useState, useTransition } from "react";
import PlaceInput, { type PickedPlace } from "@/components/ui/PlaceInput";
import { saveMetroAction, setMetroActiveAction } from "@/app/admin/actions";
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
};

const blankPlace: PickedPlace = { placeId: null, text: "", sessionToken: null };

/** "Charlotte, NC 28202" style text from the picker → "charlotte-nc" suggestion. */
const suggestSlug = (text: string) => {
  const [city, rest] = text.split(",").map((s) => s.trim());
  const st = rest?.split(" ")[0] ?? "";
  return `${city ?? ""}-${st}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
};

function MetroForm({ row, launchStates, onDone }: { row: MetroAdminRow | null; launchStates: string[]; onDone: (msg: string) => void }) {
  const [center, setCenter] = useState<PickedPlace>(row ? { ...blankPlace, text: `${row.name}, ${row.state}` } : blankPlace);
  const [label, setLabel] = useState(row?.label ?? "");
  const [slug, setSlug] = useState(row?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(false);
  const [covers, setCovers] = useState((row?.covers ?? []).join(", "));
  const [radius, setRadius] = useState(String(row?.radiusMiles ?? 60));
  const [sort, setSort] = useState(String(row?.sortOrder ?? 100));
  const [active, setActive] = useState(row?.active ?? true);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const pickCenter = (p: PickedPlace) => {
    setCenter(p);
    if (!row && p.placeId) {
      const city = p.text.split(",").slice(0, 2).join(",").trim();
      if (!label.trim()) setLabel(city.slice(0, 40));
      if (!slugTouched) setSlug(suggestSlug(p.text));
    }
  };

  return (
    <form
      className={`${panelClasses} mt-4 grid gap-4 p-6 sm:grid-cols-2`}
      onSubmit={(e) => {
        e.preventDefault();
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
              ? `Saved ${r.slug}. It's outside the launch area (${launchStates.join(", ")}), so it's switched off. Turn it on when you're ready.`
              : `Saved ${r.slug}.`
          );
        });
      }}
    >
      <h2 className="font-semibold sm:col-span-2">{row ? `Edit ${row.label}` : "Add a metro area"}</h2>
      <div className="sm:col-span-2">
        <label className={labelClasses} htmlFor="metro-center">
          Center city
        </label>
        <PlaceInput id="metro-center" kind="city" value={center} onChange={pickCenter} placeholder="e.g. Columbia, SC" />
        <p className={hintClasses}>
          {row ? "Pick a new city only to move the center. " : ""}Distance for listings and auto-pick is measured from here.
        </p>
      </div>
      <label className="block">
        <span className={labelClasses}>Name in the dropdown</span>
        <input className={fieldClasses} value={label} maxLength={40} required onChange={(e) => setLabel(e.target.value)} placeholder="Columbia, SC" />
        <span className={hintClasses}>Shown exactly as typed to couples and vendors.</span>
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
        <span className={hintClasses}>{row ? "Can't change: it's in public URLs." : "Used in /wedding-vendors/… URLs. Can't change later."}</span>
      </label>
      <label className="block sm:col-span-2">
        <span className={labelClasses}>Towns it covers (optional)</span>
        <input className={fieldClasses} value={covers} onChange={(e) => setCovers(e.target.value)} placeholder="Columbia, Lexington, Irmo, Cayce" />
        <span className={hintClasses}>Comma-separated, up to 12. Shown under the dropdown so people on the edge pick the right metro.</span>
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
      <label className={`${inlineLabelClasses} sm:col-span-2`}>
        <input type="checkbox" className={checkClasses} checked={active} onChange={(e) => setActive(e.target.checked)} />
        Offered to couples and vendors
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
          {pending ? "Saving…" : row ? "Save" : "Add metro"}
        </button>
        <button type="button" disabled={pending} className={buttonClasses("ghost", "md")} onClick={() => onDone("")}>
          Cancel
        </button>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}

export default function MetroAdmin({ rows, launchStates }: { rows: MetroAdminRow[]; launchStates: string[] }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const toggle = (r: MetroAdminRow) => {
    setMsg("");
    setError("");
    if (r.active) {
      const ok = window.confirm(
        `${r.label} has ${r.vendors} vendor${r.vendors === 1 ? "" : "s"} and ${r.projects} wedding${r.projects === 1 ? "" : "s"}. ` +
          "They keep it, but no one new can pick it, and its listing pages leave search. Switch it off?"
      );
      if (!ok) return;
    }
    start(async () => {
      const res = await setMetroActiveAction(r.slug, !r.active);
      if (!res.ok) setError(res.error);
      else setMsg(`${r.label} is ${r.active ? "switched off" : "on"}.`);
    });
  };

  const done = (m: string) => {
    setEditing(null);
    setMsg(m);
  };

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClasses("primary", "md")} onClick={() => setEditing("new")} disabled={editing === "new"}>
          Add metro area
        </button>
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
      {editing === "new" && <MetroForm row={null} launchStates={launchStates} onDone={done} />}

      <div className={`${panelClasses} mt-6 overflow-x-auto`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3 font-medium">Name in dropdown</th>
              <th className="px-4 py-3 font-medium">Slug</th>
              <th className="px-4 py-3 font-medium">Covers</th>
              <th className="px-4 py-3 font-medium">Vendors</th>
              <th className="px-4 py-3 font-medium">Weddings</th>
              <th className="px-4 py-3 font-medium">In search</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.slug} className={r.active ? "" : "bg-gray-50 text-gray-500"}>
                <td className="px-4 py-3 font-medium text-gray-900">
                  {r.label}
                  <span className="block text-xs font-normal text-gray-500">
                    Center: {r.name}, {r.state} · {r.radiusMiles} mi{launchStates.includes(r.state) ? "" : " · outside launch area"}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-xs">{r.slug}</td>
                <td className="max-w-56 truncate px-4 py-3" title={r.covers.join(", ")}>
                  {r.covers.join(", ") || "—"}
                </td>
                <td className="px-4 py-3">{r.vendors}</td>
                <td className="px-4 py-3">{r.projects}</td>
                <td className="px-4 py-3">{r.listingLive ? "Yes" : "No"}</td>
                <td className="px-4 py-3">{r.active ? "On" : "Off"}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button type="button" className="text-cyan-700 underline" onClick={() => setEditing(r.slug)}>
                    Edit
                  </button>
                  <button type="button" disabled={pending} className="ml-3 text-gray-700 underline disabled:opacity-50" onClick={() => toggle(r)}>
                    {r.active ? "Switch off" : "Turn on"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows
        .filter((r) => r.slug === editing)
        .map((r) => (
          <MetroForm key={r.slug} row={r} launchStates={launchStates} onDone={done} />
        ))}
    </div>
  );
}
