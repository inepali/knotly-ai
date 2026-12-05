// src/lib/ai-allowance-view.ts — wording for the vendor's "AI assistant" usage (Account page).
// Data comes from vendor_ai_allowance() (vendor-ai-allowance-spec.md).

export type AiAllowance = {
  included_agent: number;
  included_chat: number;
  included_widget: number;
  agent_price_millicents: number;
  chat_price_millicents: number;
  cost_floor_pct: number;
  free_until: string | null;
  free_cap_agent: number;
  agent_used: number;
  chat_used: number;
  widget_used: number;
  charged_cents: number;
  waived_replies: number;
};

/** 2000 millicents → "2¢", 200 → "0.2¢", 150000 → "$1.50". */
export function priceLabel(millicents: number) {
  const cents = millicents / 1000;
  if (cents >= 100) return `$${(cents / 100).toFixed(2)}`;
  return `${Number(cents.toFixed(2))}¢`;
}

/** "Jan 1" in Eastern time. */
const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

export function aiUsageView(a: AiAllowance, now = new Date()) {
  const freeNow = !!a.free_until && now < new Date(a.free_until);
  const meter = (used: number, included: number) => ({
    used,
    included,
    over: Math.max(0, used - included),
    pct: included > 0 ? Math.min(100, Math.round((used / included) * 100)) : used > 0 ? 100 : 0,
  });
  const agent = meter(a.agent_used, a.included_agent);
  const chat = meter(a.chat_used, a.included_chat);
  // Website Assistant add-on: its own included replies (0 without the add-on).
  const widget = a.included_widget > 0 || a.widget_used > 0 ? meter(a.widget_used, a.included_widget) : null;
  const extra = freeNow
    ? `Replies over the included ones are free until ${shortDate(a.free_until!)} while Knotly launches.`
    : `After that, each assistant reply is ${priceLabel(a.agent_price_millicents)} and each page-chat reply ${priceLabel(
        a.chat_price_millicents
      )}, from your balance.`;
  return { agent, chat, widget, freeNow, extra, chargedCents: a.charged_cents, waived: a.waived_replies };
}
