import { describe, expect, it } from "vitest";
import { modelIdOf, readGateway, readTokens } from "./ai-usage-read";

describe("readTokens", () => {
  it("reads language model usage", () => {
    expect(readTokens({ inputTokens: 1200, outputTokens: 300, cachedInputTokens: 800 })).toEqual({
      input: 1200,
      cached: 800,
      cacheWrite: 0,
      output: 300,
    });
  });

  it("reads cache writes from usage details or Anthropic metadata", () => {
    expect(readTokens({ inputTokens: 10, inputTokenDetails: { cacheWriteTokens: 6 } }).cacheWrite).toBe(6);
    expect(readTokens({ inputTokens: 10 }, { anthropic: { cacheCreationInputTokens: 7 } }).cacheWrite).toBe(7);
  });

  it("reads cache tokens from inputTokenDetails too", () => {
    expect(readTokens({ inputTokens: 10, outputTokens: 2, inputTokenDetails: { cacheReadTokens: 4 } }).cached).toBe(4);
  });

  it("reads embedding usage", () => {
    expect(readTokens({ tokens: 42 })).toEqual({ input: 42, cached: 0, cacheWrite: 0, output: 0 });
  });

  it("is zero for missing or junk values", () => {
    expect(readTokens(undefined)).toEqual({ input: 0, cached: 0, cacheWrite: 0, output: 0 });
    expect(readTokens({ inputTokens: NaN, outputTokens: -5 })).toEqual({ input: 0, cached: 0, cacheWrite: 0, output: 0 });
  });
});

describe("readGateway", () => {
  it("is empty on direct calls", () => {
    expect(readGateway(undefined)).toEqual({ costMicros: null, generationId: null });
    expect(readGateway({ anthropic: {} })).toEqual({ costMicros: null, generationId: null });
  });

  it("turns a dollar cost into micros", () => {
    expect(readGateway({ gateway: { cost: "0.013245", generationId: "gen_1" } })).toEqual({
      costMicros: 13245,
      generationId: "gen_1",
    });
    expect(readGateway({ gateway: { cost: 0.0005 } }).costMicros).toBe(500);
  });
});

describe("modelIdOf", () => {
  it("prefers the model that actually answered", () => {
    expect(modelIdOf({ modelId: "anthropic/claude-haiku-5.5" }, { modelId: "openai/gpt-6-luna" })).toBe(
      "openai/gpt-6-luna"
    );
    expect(modelIdOf({ modelId: "claude-sonnet-5" })).toBe("claude-sonnet-5");
    expect(modelIdOf("openai/text-embedding-3-small")).toBe("openai/text-embedding-3-small");
  });
});
