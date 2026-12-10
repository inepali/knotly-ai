// src/components/admin/AddonPricingForm.tsx — Admin → Pricing → Couple add-ons: the price and on/off
// of each add-on and bundle. Applies to the next checkout; couples who already bought keep it.
"use client";
import { useState, useTransition } from "react";
import { saveAddonPricingAction } from "@/app/admin/actions";
import type { AddonPriceRow } from "@/lib/actions/catalog-pricing";
import { buttonClasses, checkClasses, fieldSmClasses } from "@/components/ui/fields";

const dollars = (c: number) => (c % 100 ? (c / 100).toFixed(2) : String(c / 100));

export default function AddonPricingForm({ rows }: { rows: AddonPriceRow[] }) {
  const [v, setV] = useState(() => Object.fromEntries(rows.map((r) => [r.key, { price: dollars(r.price_cents), active: r.active }])));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const name = new Map(rows.map((r) => [r.key, r.name]));
  const single = rows.filter((r) => r.kind === "one_time");
  const bundles = rows.filter((r) => r.kind === "bundle");

  const piecewise = (b: AddonPriceRow) =>
    b.includes.reduce((s, k) => s + (/^\d+(\.\d{1,2})?$/.test(v[k]?.price ?? "") ? Number(v[k].price) : 0), 0);

  // A plain function (not a component), so inputs keep focus while typing.
  const row = (r: AddonPriceRow) => (
    <tr key={r.key}>
      <td className="py-2 pr-4">
        <span className="font-medium text-gray-900">{r.name}</span>
        {r.kind === "bundle" && (
          <span className="block text-xs text-gray-500">
            {r.includes.map((k) => name.get(k) ?? k).join(", ")} · separately ${piecewise(r).toFixed(2).replace(/\.00$/, "")}
          </span>
        )}
      </td>
      <td className="py-2 pr-4">
        <div className="flex items-center gap-1">
          <span className="text-gray-500">$</span>
          <input
            aria-label={`${r.name} price`}
            className={`${fieldSmClasses} w-24`}
            inputMode="decimal"
            value={v[r.key].price}
            onChange={(e) => setV((s) => ({ ...s, [r.key]: { ...s[r.key], price: e.target.value } }))}
          />
        </div>
      </td>
      <td className="py-2">
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className={checkClasses}
            checked={v[r.key].active}
            onChange={(e) => setV((s) => ({ ...s, [r.key]: { ...s[r.key], active: e.target.checked } }))}
          />
          Offered
        </label>
      </td>
    </tr>
  );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg("");
        setError("");
        const bad = rows.find((r) => !/^\d+(\.\d{1,2})?$/.test(v[r.key].price.trim()));
        if (bad) return setError(`${bad.name}: price in dollars, like 5 or 4.99.`);
        start(async () => {
          const r = await saveAddonPricingAction({
            items: rows.map((r) => ({ key: r.key, priceCents: Math.round(Number(v[r.key].price) * 100), active: v[r.key].active })),
          });
          if (!r.ok) setError(r.error);
          else setMsg("Saved. New prices apply to the next checkout and show on the site now.");
        });
      }}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-gray-500">
            <tr>
              <th className="py-1 pr-4 font-medium">Add-on (once per wedding)</th>
              <th className="py-1 pr-4 font-medium">Price</th>
              <th className="py-1 font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {single.map(row)}
          </tbody>
          {bundles.length > 0 && (
            <>
              <thead className="text-xs text-gray-500">
                <tr>
                  <th className="pt-5 pb-1 pr-4 font-medium">Bundles</th>
                  <th />
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">{bundles.map(row)}</tbody>
            </>
          )}
        </table>
      </div>
      <p className="text-xs text-gray-500">
        A bundle must cost less than its add-ons bought separately. Turning an add-on off hides it from new checkouts; couples
        who own it keep it.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
          {pending ? "Saving…" : "Save add-on prices"}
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
