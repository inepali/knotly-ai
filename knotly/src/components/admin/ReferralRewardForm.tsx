// src/components/admin/ReferralRewardForm.tsx — Admin → Pricing → Referral reward. Both vendors get
// this much credit when the referred vendor is Verified (the new vendor's signup credit counts toward
// it). Applies to referrals paid from now on.
"use client";
import { useState, useTransition } from "react";
import { saveReferralRewardAction } from "@/app/admin/actions";
import { buttonClasses, fieldClasses, labelClasses } from "@/components/ui/fields";

export default function ReferralRewardForm({ cents }: { cents: number }) {
  const [value, setValue] = useState(cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg("");
        setError("");
        if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) return setError("Amount in dollars, like 20 or 25.50.");
        start(async () => {
          const r = await saveReferralRewardAction({ referralCreditCents: Math.round(Number(value) * 100) });
          if (!r.ok) setError(r.error);
          else setMsg("Saved. Applies to referrals paid from now on.");
        });
      }}
    >
      <label className="block">
        <span className={labelClasses}>Reward for each vendor ($)</span>
        <input className={`${fieldClasses} w-32`} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} required />
      </label>
      <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
        {pending ? "Saving…" : "Save referral reward"}
      </button>
      {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
