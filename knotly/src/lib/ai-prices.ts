// src/lib/ai-prices.ts — list prices per model, to work out what a call cost when the provider
// doesn't say (direct Anthropic/OpenAI calls; the AI Gateway reports its own cost).
// Prices are USD per million tokens, which is also micro-dollars per token, so
// cost_micros = Σ tokens × price. Pure: no server imports (unit-tested).
//
// Sources, checked Dec 5, 2026 (re-check when a model or price changes):
//   Anthropic pricing docs: Haiku 5.5 $0.10 in / $0.50 out / $0.01 cache read / $0.125 cache write
//     (×5 when the prompt is over 100K tokens); Sonnet 5 $2 / $10 / $0.20 / $2.50;
//     Sonnet 5.5 $2 / $10 / $0.10 / $2.50.
//   OpenAI pricing docs: gpt-6-luna $0.10 / $0.50 / $0.01 cached (prompts over 272K: input ×2,
//     output ×1.5); text-embedding-3-small $0.02 in.

export type ModelPrice = {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** Long prompts cost more for some models: over `tokens`, multiply each rate. */
  longPrompt?: { tokens: number; input: number; output: number; cache: number };
};

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125, longPrompt: { tokens: 100_000, input: 5, output: 5, cache: 5 } },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "gpt-6-luna": { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.1, longPrompt: { tokens: 272_000, input: 2, output: 1.5, cache: 2 } },
  "text-embedding-3-small": { input: 0.02, output: 0, cacheRead: 0.02, cacheWrite: 0.02 },
};

/** "anthropic/claude-haiku-5.5" or "claude-haiku-5-5-20261007" → its price row (longest match). */
export function priceFor(modelId: string): ModelPrice | null {
  const id = modelId.toLowerCase().replace(/^[a-z0-9-]+\//, "").replace(/\./g, "-");
  const key = Object.keys(MODEL_PRICES)
    .filter((k) => id === k || id.startsWith(`${k}-`))
    .sort((a, b) => b.length - a.length)[0];
  return key ? MODEL_PRICES[key] : null;
}

export type TokenCounts = { input: number; cached: number; cacheWrite: number; output: number };

/**
 * What a call cost, in micro-dollars (1,000,000 = $1). `input` is the whole prompt; `cached`
 * (cache reads) and `cacheWrite` are the parts of it billed at their own rates. Null for an
 * unknown model, so a missing price is never mistaken for a free call.
 */
export function estimateCostMicros(modelId: string, t: TokenCounts): number | null {
  const p = priceFor(modelId);
  if (!p) return null;
  const long = p.longPrompt && t.input > p.longPrompt.tokens ? p.longPrompt : null;
  const fresh = Math.max(0, t.input - t.cached - t.cacheWrite);
  const cost =
    fresh * p.input * (long?.input ?? 1) +
    t.cached * p.cacheRead * (long?.cache ?? 1) +
    t.cacheWrite * p.cacheWrite * (long?.cache ?? 1) +
    t.output * p.output * (long?.output ?? 1);
  return Math.round(cost);
}
