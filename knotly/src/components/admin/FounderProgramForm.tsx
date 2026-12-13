// src/components/admin/FounderProgramForm.tsx — Admin → Pricing → Founder Vendors (founder-vendors-spec.md).
// How many Founder spots there are, and the one-time bonus once enough referrals are verified.
"use client";
import { useState, useTransition } from "react";
import { saveFounderProgramAction } from "@/app/admin/actions";
import { buttonClasses, fieldClasses, labelClasses } from "@/components/ui/fields";

const dollars = (cents: number) => (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));

export default function FounderProgramForm({ limit, bonusCents, bonusReferrals, taken }: { limit: number; bonusCents: number; bonusReferrals: number; taken: number }) {
  const [spots, setSpots] = useState(String(limit));
  const [bonus, setBonus] = useState(dollars(bonusCents));
  const [refs, setRefs] = useState(String(bonusReferrals));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg("");
        setError("");
        if (!/^\d+(\.\d{1,2})?$/.test(bonus.trim())) return setError("Bonus in dollars, like 40 or 40.50.");
        if (!/^\d+$/.test(spots.trim()) || !/^\d+$/.test(refs.trim())) return setError("Spots and referrals are whole numbers.");
        start(async () => {
          const r = await saveFounderProgramAction({ limit: Number(spots), bonusCents: Math.round(Number(bonus) * 100), bonusReferrals: Number(refs) });
          if (!r.ok) setError(r.error);
          else setMsg("Saved.");
        });
      }}
    >
      <p className="text-sm text-gray-700">
        <strong className="tabular-nums">{taken}</strong> of {limit} spots taken.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className={labelClasses}>Founder spots</span>
          <input className={`${fieldClasses} w-28`} inputMode="numeric" value={spots} onChange={(e) => setSpots(e.target.value)} required />
        </label>
        <label className="block">
          <span className={labelClasses}>Bonus ($)</span>
          <input className={`${fieldClasses} w-28`} inputMode="decimal" value={bonus} onChange={(e) => setBonus(e.target.value)} required />
        </label>
        <label className="block">
          <span className={labelClasses}>After this many verified referrals</span>
          <input className={`${fieldClasses} w-28`} inputMode="numeric" value={refs} onChange={(e) => setRefs(e.target.value)} required />
        </label>
        <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
          {pending ? "Saving…" : "Save Founder settings"}
        </button>
      </div>
      {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
