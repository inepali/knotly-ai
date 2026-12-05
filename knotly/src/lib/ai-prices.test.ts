import { describe, it, expect } from "vitest";
import { estimateCostMicros, priceFor } from "./ai-prices";

describe("priceFor", () => {
  it("matches gateway ids, direct ids and dated snapshots", () => {
    expect(priceFor("anthropic/claude-haiku-5.5")?.input).toBe(0.1);
    expect(priceFor("claude-haiku-5-5")?.input).toBe(0.1);
    expect(priceFor("claude-haiku-5-5-20261007")?.input).toBe(0.1);
    expect(priceFor("openai/text-embedding-3-small")?.input).toBe(0.02);
  });
  it("tells Sonnet 5 from Sonnet 5.5 (longest match)", () => {
    expect(priceFor("claude-sonnet-5")?.cacheRead).toBe(0.2);
    expect(priceFor("anthropic/claude-sonnet-5.5")?.cacheRead).toBe(0.1);
  });
  it("knows nothing about unknown models", () => {
    expect(priceFor("mystery-model")).toBeNull();
    expect(estimateCostMicros("mystery-model", { input: 1000, cached: 0, cacheWrite: 0, output: 100 })).toBeNull();
  });
});

describe("estimateCostMicros", () => {
  it("prices a logged page-chat reply on Haiku 5.5 (~$0.0005)", () => {
    // 5,157 in (2,175 cache reads), 324 out → 2,982×0.10 + 2,175×0.01 + 324×0.50
    expect(estimateCostMicros("claude-haiku-5-5", { input: 5157, cached: 2175, cacheWrite: 0, output: 324 })).toBe(482);
  });
  it("prices cache writes at their own rate", () => {
    expect(estimateCostMicros("claude-sonnet-5", { input: 6000, cached: 0, cacheWrite: 3000, output: 600 })).toBe(
      3000 * 2 + 3000 * 2.5 + 600 * 10
    );
  });
  it("applies Haiku's long-prompt rate past 100K tokens", () => {
    expect(estimateCostMicros("claude-haiku-5-5", { input: 200_000, cached: 0, cacheWrite: 0, output: 1000 })).toBe(
      200_000 * 0.5 + 1000 * 2.5
    );
  });
  it("prices embeddings", () => {
    expect(estimateCostMicros("text-embedding-3-small", { input: 1_000_000, cached: 0, cacheWrite: 0, output: 0 })).toBe(20_000);
  });
});
