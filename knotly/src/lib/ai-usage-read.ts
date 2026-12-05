// src/lib/ai-usage-read.ts — pure helpers that pull tokens, cost and model id out of AI SDK results.
// Kept free of server imports so they can be unit-tested.

type Num = number | undefined | null;
const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);

/**
 * Token counts from any AI SDK result (language model usage or embedding usage). `input` is the
 * whole prompt; `cached` (cache reads) and `cacheWrite` are parts of it with their own prices.
 * Cache writes come from the usage details, or Anthropic's provider metadata.
 */
export function readTokens(usage: unknown, providerMetadata?: unknown): { input: number; cached: number; cacheWrite: number; output: number } {
  const u = (usage ?? {}) as {
    inputTokens?: Num;
    outputTokens?: Num;
    cachedInputTokens?: Num;
    inputTokenDetails?: { cacheReadTokens?: Num; cacheWriteTokens?: Num };
    tokens?: Num; // embeddings
  };
  const anthropic = (providerMetadata as { anthropic?: { cacheCreationInputTokens?: Num } } | undefined)?.anthropic;
  return {
    input: n(u.inputTokens ?? u.tokens),
    cached: n(u.cachedInputTokens ?? u.inputTokenDetails?.cacheReadTokens),
    cacheWrite: n(u.inputTokenDetails?.cacheWriteTokens ?? anthropic?.cacheCreationInputTokens),
    output: n(u.outputTokens),
  };
}

/** Cost and generation id the Gateway attaches to a response (absent on direct calls). */
export function readGateway(providerMetadata: unknown): { costMicros: number | null; generationId: string | null } {
  const g = (providerMetadata as { gateway?: Record<string, unknown> } | undefined)?.gateway;
  if (!g) return { costMicros: null, generationId: null };
  const raw = g.cost ?? g.totalCost;
  const usd = typeof raw === "string" ? Number(raw) : typeof raw === "number" ? raw : NaN;
  return {
    costMicros: Number.isFinite(usd) ? Math.round(usd * 1_000_000) : null,
    generationId: typeof g.generationId === "string" ? g.generationId : null,
  };
}

/** Model id that actually answered (differs from the requested one when a fallback ran). */
export function modelIdOf(model: unknown, response?: unknown): string {
  const served = (response as { modelId?: unknown } | undefined)?.modelId;
  if (typeof served === "string" && served) return served;
  if (typeof model === "string") return model;
  const id = (model as { modelId?: unknown } | undefined)?.modelId;
  return typeof id === "string" ? id : "unknown";
}
