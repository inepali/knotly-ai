// src/lib/actions/ai-pricing.ts — the AI allowance settings on Admin → Pricing (vendor-ai-allowance-spec.md).
// Same rows as the other prices (pricing_config: default + per metro), plus per-vendor overrides.
// Changes apply to the next AI reply; replies already counted keep what they were charged.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";

const count = z.number().int().min(0).max(100_000);
const millicents = z.number().int().min(0).max(100_000); // ≤ $1 per reply

/** "2" or "0.2" (cents) → 2000 / 200 millicents. NaN when it isn't a number with ≤ 3 decimals. */
export const centsToMillicents = (s: string) => {
  const t = s.trim().replace(/¢$/, "");
  return /^\d+(\.\d{1,3})?$/.test(t) ? Math.round(Number(t) * 1000) : Number.NaN;
};
export const millicentsToCents = (m: number) => String(Number((m / 1000).toFixed(3)));

/** "2027-01-01" → midnight Eastern (EST, UTC−5: the launch window is in winter). Null for "". */
export const freeUntilFromDate = (d: string) => {
  const t = d.trim();
  if (!t) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? `${t}T05:00:00.000Z` : "invalid";
};

export const AiPricingInput = z.object({
  metroSlug: z.string().min(1).max(80).nullable(),
  includedAgentReplies: count,
  includedChatReplies: count,
  agentReplyPriceMillicents: millicents,
  chatReplyPriceMillicents: millicents,
  costFloorPct: z.number().int().min(0).max(1000),
  overageFreeUntil: z.iso.datetime().nullable(),
  freePeriodCapAgentReplies: count,
});
export type AiPricingInput = z.input<typeof AiPricingInput>;

export type AiPricingRow = {
  metro_slug: string | null;
  ai_included_agent_replies: number;
  ai_included_chat_replies: number;
  ai_agent_reply_price_millicents: number;
  ai_chat_reply_price_millicents: number;
  ai_cost_floor_pct: number;
  ai_overage_free_until: string | null;
  ai_free_period_cap_agent_replies: number;
};

export const AI_PRICING_COLUMNS =
  "metro_slug, ai_included_agent_replies, ai_included_chat_replies, ai_agent_reply_price_millicents, ai_chat_reply_price_millicents, ai_cost_floor_pct, ai_overage_free_until, ai_free_period_cap_agent_replies";

/** Save the AI settings of the default row or an existing metro row. */
export async function saveAiPricing(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(AiPricingInput, input);
  if (!p.ok) return p;
  const d = p.data;
  const row = {
    ai_included_agent_replies: d.includedAgentReplies,
    ai_included_chat_replies: d.includedChatReplies,
    ai_agent_reply_price_millicents: d.agentReplyPriceMillicents,
    ai_chat_reply_price_millicents: d.chatReplyPriceMillicents,
    ai_cost_floor_pct: d.costFloorPct,
    ai_overage_free_until: d.overageFreeUntil,
    ai_free_period_cap_agent_replies: d.freePeriodCapAgentReplies,
    updated_at: new Date().toISOString(),
    updated_by: adminId,
  };
  const q = admin.from("pricing_config").update(row);
  const { data, error } = await (d.metroSlug === null ? q.is("metro_slug", null) : q.eq("metro_slug", d.metroSlug)).select("metro_slug");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Save this metro's prices first, then its AI settings.");
  return ok({ saved: d.metroSlug ?? "default" });
}

// Website Assistant add-on (vendor-website-widget-spec.md): price, trial, included website
// replies, and the launch switch. Kept on the default row; every vendor uses the default.
export const WebsiteAssistantPricingInput = z.object({
  freeLaunch: z.boolean(),
  priceCents: z.number().int().min(0).max(100_000),
  trialDays: z.number().int().min(0).max(90),
  includedReplies: count,
});
export type WebsiteAssistantPricingInput = z.input<typeof WebsiteAssistantPricingInput>;
export type WebsiteAssistantPricingRow = {
  website_assistant_free_launch: boolean;
  website_assistant_cents: number;
  website_assistant_trial_days: number;
  ai_included_widget_replies: number;
};

export async function saveWebsiteAssistantPricing(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(WebsiteAssistantPricingInput, input);
  if (!p.ok) return p;
  const { error } = await admin
    .from("pricing_config")
    .update({
      website_assistant_free_launch: p.data.freeLaunch,
      website_assistant_cents: p.data.priceCents,
      website_assistant_trial_days: p.data.trialDays,
      ai_included_widget_replies: p.data.includedReplies,
      updated_at: new Date().toISOString(),
      updated_by: adminId,
    })
    .is("metro_slug", null);
  return error ? fail(error.message) : ok({ saved: "website_assistant" });
}

export async function loadWebsiteAssistantPricing(admin: Sb) {
  const { data } = await admin
    .from("pricing_config")
    .select("website_assistant_free_launch, website_assistant_cents, website_assistant_trial_days, ai_included_widget_replies")
    .is("metro_slug", null)
    .maybeSingle();
  return (data as WebsiteAssistantPricingRow | null) ?? null;
}

export const VendorAiOverrideInput = z.object({
  vendorId: z.uuid(),
  includedAgentReplies: count.nullable(),
  includedChatReplies: count.nullable(),
  note: z.string().trim().max(300),
  expiresAt: z.iso.datetime().nullable(),
});
export type VendorAiOverrideInput = z.input<typeof VendorAiOverrideInput>;

/** Give one vendor different included replies (both null = remove the override). */
export async function saveVendorAiOverride(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(VendorAiOverrideInput, input);
  if (!p.ok) return p;
  const d = p.data;
  if (d.includedAgentReplies === null && d.includedChatReplies === null) {
    const { error } = await admin.from("vendor_ai_overrides").delete().eq("vendor_id", d.vendorId);
    return error ? fail(error.message) : ok({ removed: d.vendorId });
  }
  const { error } = await admin.from("vendor_ai_overrides").upsert(
    {
      vendor_id: d.vendorId,
      included_agent_replies: d.includedAgentReplies,
      included_chat_replies: d.includedChatReplies,
      note: d.note,
      expires_at: d.expiresAt,
      set_by: adminId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "vendor_id" }
  );
  return error ? fail(error.message) : ok({ saved: d.vendorId });
}

export type AiUsageRow = {
  vendor_id: string;
  business_name: string;
  agent_replies: number;
  chat_replies: number;
  overage_replies: number;
  cost_cents: number;
  charged_cents: number;
  has_override: boolean;
};
export type VendorAiOverride = {
  vendor_id: string;
  included_agent_replies: number | null;
  included_chat_replies: number | null;
  note: string;
  expires_at: string | null;
  vendors: { business_name: string } | null;
};

/** This month's AI use per vendor, settings rows and overrides. Service-role read. */
export async function loadAiPricing(admin: Sb) {
  const [{ data: rows }, { data: usage }, { data: overrides }] = await Promise.all([
    admin.from("pricing_config").select(AI_PRICING_COLUMNS).order("metro_slug", { ascending: true, nullsFirst: true }),
    admin.rpc("admin_ai_usage_month"),
    admin
      .from("vendor_ai_overrides")
      .select("vendor_id, included_agent_replies, included_chat_replies, note, expires_at, vendors(business_name)")
      .order("updated_at", { ascending: false }),
  ]);
  return {
    rows: (rows ?? []) as AiPricingRow[],
    usage: ((usage ?? []) as AiUsageRow[]).map((u) => ({ ...u, cost_cents: Number(u.cost_cents), charged_cents: Number(u.charged_cents) })),
    overrides: (overrides ?? []) as unknown as VendorAiOverride[],
  };
}
