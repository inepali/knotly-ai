// src/components/admin/PricingForm.tsx — edit one pricing_config row (default or a metro).
"use client";
import { useState, useTransition } from "react";
import { removeMetroPricingAction, savePricingAction } from "@/app/admin/actions";
import { centsToDollars, dollarsToCents, type PricingRow } from "@/lib/actions/pricing";
import { fieldClasses, labelClasses, buttonClasses } from "@/components/ui/fields";

type Field = { key: string; label: string; money: boolean; hint?: string };
const FIELDS: Field[] = [
  { key: "lead_fee_cents", label: "Lead fee ($)", money: true, hint: "Charged when a couple opens an estimate" },
  { key: "signup_credit_cents", label: "Signup credit ($)", money: true },
  { key: "reload_below_cents", label: "Reload allowed below ($)", money: true },
  { key: "reload_step_cents", label: "Reload step ($)", money: true },
  { key: "reload_max_steps", label: "Max steps per reload", money: false },
  { key: "sms_free_monthly", label: "Free texts a month", money: false },
  { key: "sms_overage_cents", label: "Each text after that ($)", money: true },
  // Direct requests (client-direct-request-spec.md §7)
  { key: "direct_request_fee_cents", label: "Request fee ($)", money: true, hint: "Charged when a vendor connects through a direct request" },
  { key: "direct_request_expiry_hours", label: "Request expires after (hours)", money: false },
  { key: "direct_request_msg_limit", label: "Messages per side before connecting", money: false },
  { key: "direct_request_max_reoffers", label: "New offers after a price decline", money: false },
  { key: "default_request_cap", label: "Starting cap per category", money: false, hint: "Estimates + requests; couples can change it" },
  { key: "low_offer_threshold_pct", label: "Low-offer warning below (% of market)", money: false },
  { key: "market_price_min_sample", label: "Vendors needed for a market price", money: false },
  // Coverage areas (vendor-coverage-areas-spec.md §2). On a metro's row: that metro's prices.
  { key: "coverage_metro_cents", label: "Metro coverage area ($/month)", money: true, hint: "Price to add this metro. Existing areas keep their price" },
  { key: "coverage_city_cents", label: "City coverage area ($/month)", money: true, hint: "Cities inside this metro (default: everywhere else)" },
];

// Defaults until the direct-requests migration is applied (columns missing → shown as these).
const FALLBACK: Record<string, number> = {
  direct_request_fee_cents: 199,
  direct_request_expiry_hours: 72,
  direct_request_msg_limit: 3,
  direct_request_max_reoffers: 2,
  default_request_cap: 5,
  low_offer_threshold_pct: 70,
  market_price_min_sample: 5,
  coverage_metro_cents: 900,
  coverage_city_cents: 900,
};

export default function PricingForm({ row, metroSlug, canRemove }: { row: PricingRow; metroSlug: string | null; canRemove: boolean }) {
  const init = Object.fromEntries(
    FIELDS.map((f) => {
      const v = (row[f.key as keyof PricingRow] as number | undefined) ?? FALLBACK[f.key] ?? 0;
      return [f.key, f.money ? centsToDollars(v) : String(v)];
    })
  );
  const [v, setV] = useState<Record<string, string>>(init);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const num = (k: string, money: boolean) => (money ? dollarsToCents(v[k]) : /^\d+$/.test(v[k].trim()) ? Number(v[k]) : Number.NaN);

  return (
    <form
      className="grid gap-3 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg("");
        setError("");
        start(async () => {
          const r = await savePricingAction({
            metroSlug,
            leadFeeCents: num("lead_fee_cents", true),
            signupCreditCents: num("signup_credit_cents", true),
            reloadBelowCents: num("reload_below_cents", true),
            reloadStepCents: num("reload_step_cents", true),
            reloadMaxSteps: num("reload_max_steps", false),
            smsFreeMonthly: num("sms_free_monthly", false),
            smsOverageCents: num("sms_overage_cents", true),
            directRequestFeeCents: num("direct_request_fee_cents", true),
            directRequestExpiryHours: num("direct_request_expiry_hours", false),
            directRequestMsgLimit: num("direct_request_msg_limit", false),
            directRequestMaxReoffers: num("direct_request_max_reoffers", false),
            defaultRequestCap: num("default_request_cap", false),
            lowOfferThresholdPct: num("low_offer_threshold_pct", false),
            marketPriceMinSample: num("market_price_min_sample", false),
            coverageMetroCents: num("coverage_metro_cents", true),
            coverageCityCents: num("coverage_city_cents", true),
          });
          if (!r.ok) setError(r.error);
          else setMsg("Saved. Applies to new estimates, requests, texts and reloads.");
        });
      }}
    >
      {FIELDS.map((f) => (
        <label key={f.key} className="block">
          <span className={labelClasses}>{f.label}</span>
          <input
            className={fieldClasses}
            inputMode={f.money ? "decimal" : "numeric"}
            value={v[f.key]}
            onChange={(e) => setV((s) => ({ ...s, [f.key]: e.target.value }))}
            required
          />
          {f.hint && <span className="mt-1 block text-xs text-gray-500">{f.hint}</span>}
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
          {pending ? "Saving…" : "Save"}
        </button>
        {canRemove && metroSlug && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (!window.confirm("Remove this metro's prices? It goes back to the default prices.")) return;
              start(async () => {
                const r = await removeMetroPricingAction(metroSlug);
                if (!r.ok) setError(r.error);
              });
            }}
            className="rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-50 disabled:opacity-40"
          >
            Use default prices
          </button>
        )}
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
