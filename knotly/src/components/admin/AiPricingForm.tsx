// src/components/admin/AiPricingForm.tsx — the AI allowance settings of one pricing row (default or metro).
"use client";
import { useState, useTransition } from "react";
import { saveAiPricingAction } from "@/app/admin/actions";
import { centsToMillicents, freeUntilFromDate, millicentsToCents, type AiPricingRow } from "@/lib/actions/ai-pricing";
import { fieldClasses, labelClasses } from "@/components/ui/fields";

type Kind = "count" | "cents" | "pct" | "date";
const FIELDS: { key: keyof AiPricingRow; label: string; kind: Kind; hint?: string }[] = [
  { key: "ai_included_agent_replies", label: "Included assistant replies / month", kind: "count", hint: "Vendor Agent replies to couples" },
  { key: "ai_included_chat_replies", label: "Included page-chat replies / month", kind: "count", hint: "Public page chat answers" },
  { key: "ai_agent_reply_price_millicents", label: "Each extra assistant reply (¢)", kind: "cents", hint: "e.g. 2" },
  { key: "ai_chat_reply_price_millicents", label: "Each extra page-chat reply (¢)", kind: "cents", hint: "e.g. 0.2 (charged once it adds up to 1¢)" },
  { key: "ai_cost_floor_pct", label: "Never below model cost × (%)", kind: "pct", hint: "120 = cost + 20%" },
  { key: "ai_overage_free_until", label: "Extra replies free until", kind: "date", hint: "Launch period; empty = charge now" },
  { key: "ai_free_period_cap_agent_replies", label: "Free-period cap (extra assistant replies)", kind: "count", hint: "Then the assistant pauses" },
];

const show = (row: AiPricingRow, f: (typeof FIELDS)[number]) => {
  const v = row[f.key];
  if (f.kind === "cents") return millicentsToCents(v as number);
  if (f.kind === "date") return v ? new Date(v as string).toLocaleDateString("en-CA", { timeZone: "America/New_York" }) : "";
  return String(v);
};

export default function AiPricingForm({ row, metroSlug }: { row: AiPricingRow; metroSlug: string | null }) {
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(FIELDS.map((f) => [f.key, show(row, f)])));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const int = (k: string) => (/^\d+$/.test(v[k].trim()) ? Number(v[k]) : Number.NaN);

  return (
    <form
      className="grid gap-3 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg("");
        setError("");
        const freeUntil = freeUntilFromDate(v.ai_overage_free_until);
        if (freeUntil === "invalid") return setError("Pick a date for the free period, or leave it empty.");
        start(async () => {
          const r = await saveAiPricingAction({
            metroSlug,
            includedAgentReplies: int("ai_included_agent_replies"),
            includedChatReplies: int("ai_included_chat_replies"),
            agentReplyPriceMillicents: centsToMillicents(v.ai_agent_reply_price_millicents),
            chatReplyPriceMillicents: centsToMillicents(v.ai_chat_reply_price_millicents),
            costFloorPct: int("ai_cost_floor_pct"),
            overageFreeUntil: freeUntil,
            freePeriodCapAgentReplies: int("ai_free_period_cap_agent_replies"),
          });
          if (!r.ok) setError(r.error);
          else setMsg("Saved. Applies to the next AI reply.");
        });
      }}
    >
      {FIELDS.map((f) => (
        <label key={f.key} className="block">
          <span className={labelClasses}>{f.label}</span>
          <input
            className={fieldClasses}
            type={f.kind === "date" ? "date" : "text"}
            inputMode={f.kind === "cents" ? "decimal" : f.kind === "date" ? undefined : "numeric"}
            value={v[f.key]}
            onChange={(e) => setV((s) => ({ ...s, [f.key]: e.target.value }))}
            required={f.kind !== "date"}
          />
          {f.hint && <span className="mt-1 block text-xs text-gray-500">{f.hint}</span>}
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
        <button type="submit" disabled={pending} className="rounded-lg bg-cyan-500 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
          {pending ? "Saving…" : "Save AI settings"}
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
