// src/components/admin/WebsiteAssistantPricingForm.tsx — Admin → Pricing → Website Assistant:
// the launch switch (free for everyone), price, trial and included website replies.
"use client";
import { useState, useTransition } from "react";
import { saveWebsiteAssistantPricingAction } from "@/app/admin/actions";
import type { WebsiteAssistantPricingRow } from "@/lib/actions/ai-pricing";
import { fieldClasses, labelClasses, buttonClasses } from "@/components/ui/fields";
import { useConfirm } from "@/components/ui/ConfirmDialog";

export default function WebsiteAssistantPricingForm({ row }: { row: WebsiteAssistantPricingRow }) {
  const [free, setFree] = useState(row.website_assistant_free_launch);
  const [price, setPrice] = useState(String(row.website_assistant_cents / 100));
  const [trial, setTrial] = useState(String(row.website_assistant_trial_days));
  const [included, setIncluded] = useState(String(row.ai_included_widget_replies));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [confirm, confirmDialog] = useConfirm();
  const whole = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : Number.NaN);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setMsg("");
        setError("");
        const dollars = price.trim();
        if (!/^\d+(\.\d{1,2})?$/.test(dollars)) return setError("Price in dollars, like 19 or 19.50.");
        if (
          !free &&
          row.website_assistant_free_launch &&
          !(await confirm({
            title: "Turn off free launch?",
            message: "Vendors without a paid plan lose their website chat until they subscribe.",
            confirmLabel: "Turn off free launch",
            tone: "danger",
          }))
        )
          return;
        start(async () => {
          const r = await saveWebsiteAssistantPricingAction({
            freeLaunch: free,
            priceCents: Math.round(Number(dollars) * 100),
            trialDays: whole(trial),
            includedReplies: whole(included),
          });
          if (!r.ok) setError(r.error);
          else setMsg("Saved.");
        });
      }}
    >
      <label className="flex items-start gap-2 text-sm text-gray-800">
        <input type="checkbox" className="mt-1" checked={free} onChange={(e) => setFree(e.target.checked)} />
        <span>
          <span className="font-medium">Free for every vendor (launch period)</span>
          <span className="block text-xs text-gray-500">
            No checkout or card, and website replies are never charged. Turn this off at public launch: vendors then
            start the paid plan (with the trial below).
          </span>
        </span>
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className={labelClasses}>Price per month ($)</span>
          <input className={fieldClasses} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
        </label>
        <label className="block">
          <span className={labelClasses}>Free trial (days)</span>
          <input className={fieldClasses} inputMode="numeric" value={trial} onChange={(e) => setTrial(e.target.value)} required />
          <span className="mt-1 block text-xs text-gray-500">Once per vendor. 0 = no trial.</span>
        </label>
        <label className="block">
          <span className={labelClasses}>Included website replies / month</span>
          <input className={fieldClasses} inputMode="numeric" value={included} onChange={(e) => setIncluded(e.target.value)} required />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
          {pending ? "Saving…" : "Save Website Assistant settings"}
        </button>
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
      {confirmDialog}
    </form>
  );
}
