// src/lib/ai-usage.ts — one row in ai_usage per model call (tokens, model, cost).
// Track only for now: nothing here charges a vendor. Logging must never break a reply,
// so every function swallows its own errors.
// Spec: ai-model-routing-cost-spec.md §4, vendor-ai-allowance-spec.md (build step 1).
import { aiProvider } from "@/agent/models";
import { modelIdOf, readGateway, readTokens } from "./ai-usage-read";
import { estimateCostMicros } from "./ai-prices";
import { supabaseAdmin } from "./supabase/admin";

export type AiFeature =
  | "vendor_agent"
  | "public_chat"
  | "widget"
  | "help"
  | "vendor_help"
  | "kb_ingest"
  | "kb_pdf"
  | "kb_search"
  | "vendor_profile"
  | "blog_writer";

export type AiUsageContext = {
  feature: AiFeature;
  vendorId?: string | null;
  userId?: string | null;
  threadId?: string | null;
  sourceId?: string | null;
};

/** AI_BILLING_ENABLED=true charges replies past the allowance to the wallet; otherwise they're only counted. */
export const aiBillingEnabled = () => process.env.AI_BILLING_ENABLED === "true";

const BILLABLE: AiFeature[] = ["vendor_agent", "public_chat", "widget"];

/**
 * May the assistant answer one more reply for this vendor (included replies left, launch period,
 * or a balance)? Always true when billing is off; true on a database error (never block on a glitch).
 */
export async function canSpendAi(vendorId: string, feature: "vendor_agent" | "public_chat" | "widget") {
  const { data, error } = await supabaseAdmin.rpc("ai_can_spend", {
    p_vendor: vendorId,
    p_feature: feature,
    p_billing: aiBillingEnabled(),
  });
  if (error) {
    console.error("[ai-usage] can spend", error.message);
    return true;
  }
  return data !== false;
}

export async function recordAiUsage(
  ctx: AiUsageContext,
  call: { model: unknown; usage?: unknown; providerMetadata?: unknown; response?: unknown; error?: unknown }
) {
  try {
    const t = readTokens(call.usage, call.providerMetadata);
    const g = readGateway(call.providerMetadata);
    const model = modelIdOf(call.model, call.response);
    // The Gateway reports what it charged; direct calls are priced from the list price table.
    const estimated = g.costMicros === null ? estimateCostMicros(model, t) : null;
    const error = call.error == null ? null : String(call.error instanceof Error ? call.error.message : call.error).slice(0, 500);
    const { data: row, error: dbError } = await supabaseAdmin.from("ai_usage").insert({
      feature: ctx.feature,
      vendor_id: ctx.vendorId ?? null,
      user_id: ctx.userId ?? null,
      thread_id: ctx.threadId ?? null,
      source_id: ctx.sourceId ?? null,
      provider: aiProvider(),
      model,
      input_tokens: t.input,
      cached_input_tokens: t.cached,
      output_tokens: t.output,
      cost_micros: g.costMicros ?? estimated,
      cost_source: g.costMicros !== null ? "gateway" : estimated !== null ? "price_table" : null,
      generation_id: g.generationId,
      ok: error === null,
      error,
    }).select("id").single();
    if (dbError && dbError.code !== "23505") console.error("[ai-usage] insert", dbError.message);
    // A vendor's reply: count it against the month's allowance and charge any overage to the wallet.
    if (row && error === null && ctx.vendorId && BILLABLE.includes(ctx.feature)) {
      const { error: billError } = await supabaseAdmin.rpc("record_ai_reply", {
        p_usage_id: row.id,
        p_billing: aiBillingEnabled(),
      });
      if (billError) console.error("[ai-usage] bill reply", billError.message);
    }
  } catch (e) {
    console.error("[ai-usage]", e instanceof Error ? e.message : e);
  }
}
