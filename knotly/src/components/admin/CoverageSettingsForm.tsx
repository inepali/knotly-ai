// src/components/admin/CoverageSettingsForm.tsx — Admin → Pricing → Coverage areas: the settings
// that apply to every vendor (vendor-coverage-areas-spec.md §2). Metro and city prices are on the
// Vendor fees rows above (default + per metro).
"use client";
import { useState, useTransition } from "react";
import { saveCoverageSettingsAction } from "@/app/admin/actions";
import { fieldClasses, labelClasses, buttonClasses } from "@/components/ui/fields";

export type CoverageSettingsRow = { coverage_founder_discount_pct: number; coverage_city_max_radius: number; coverage_max_areas: number };

export default function CoverageSettingsForm({ row }: { row: CoverageSettingsRow }) {
  const [pct, setPct] = useState(String(row.coverage_founder_discount_pct));
  const [radius, setRadius] = useState(String(row.coverage_city_max_radius));
  const [max, setMax] = useState(String(row.coverage_max_areas));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const whole = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : Number.NaN);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg("");
        setError("");
        start(async () => {
          const r = await saveCoverageSettingsAction({ founderDiscountPct: whole(pct), cityMaxRadius: whole(radius), maxAreas: whole(max) });
          if (!r.ok) setError(r.error);
          else setMsg("Saved. Applies to areas added from now on; existing areas keep their price.");
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className={labelClasses}>Founder Member discount (%)</span>
          <input className={fieldClasses} inputMode="numeric" value={pct} onChange={(e) => setPct(e.target.value)} required />
          <span className="mt-1 block text-xs text-gray-500">Off every coverage area. 0 = no discount.</span>
        </label>
        <label className="block">
          <span className={labelClasses}>Largest city radius (mi)</span>
          <input className={fieldClasses} inputMode="numeric" value={radius} onChange={(e) => setRadius(e.target.value)} required />
        </label>
        <label className="block">
          <span className={labelClasses}>Areas per vendor</span>
          <input className={fieldClasses} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} required />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
          {pending ? "Saving…" : "Save coverage settings"}
        </button>
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
    </form>
  );
}
