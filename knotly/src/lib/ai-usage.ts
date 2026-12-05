// src/lib/ai-usage.ts — one row in ai_usage per model call (tokens, model, cost).
// Track only for now: nothing here charges a vendor. Logging must never break a reply,
// so every function swallows its own errors.
// Spec: ai-model-routing-cost-spec.md §4, vendor-ai-allowance-spec.md (build step 1).
import { aiProvider } from "@/agent/models";
import { modelIdOf, readGateway, readTokens } from "./ai-usage-read";
import { supabaseAdmin } from "./supabase/admin";

export type AiFeature =
  | "vendor_agent"
  | "public_chat"
  | "help"
  | "vendor_help"
  | "kb_ingest"
  | "kb_pdf"
  | "kb_search"
  | "vendor_profile";

export type AiUsageContext = {
  feature: AiFeature;
  vendorId?: string | null;
  userId?: string | null;
  threadId?: string | null;
  sourceId?: string | null;
};

export async function recordAiUsage(
  ctx: AiUsageContext,
  call: { model: unknown; usage?: unknown; providerMetadata?: unknown; response?: unknown; error?: unknown }
) {
  try {
    const t = readTokens(call.usage);
    const g = readGateway(call.providerMetadata);
    const error = call.error == null ? null : String(call.error instanceof Error ? call.error.message : call.error).slice(0, 500);
    const { error: dbError } = await supabaseAdmin.from("ai_usage").insert({
      feature: ctx.feature,
      vendor_id: ctx.vendorId ?? null,
      user_id: ctx.userId ?? null,
      thread_id: ctx.threadId ?? null,
      source_id: ctx.sourceId ?? null,
      provider: aiProvider(),
      model: modelIdOf(call.model, call.response),
      input_tokens: t.input,
      cached_input_tokens: t.cached,
      output_tokens: t.output,
      cost_micros: g.costMicros,
      generation_id: g.generationId,
      ok: error === null,
      error,
    });
    if (dbError && dbError.code !== "23505") console.error("[ai-usage] insert", dbError.message);
  } catch (e) {
    console.error("[ai-usage]", e instanceof Error ? e.message : e);
  }
}
