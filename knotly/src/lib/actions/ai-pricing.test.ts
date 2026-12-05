import { describe, expect, it } from "vitest";
import {
  centsToMillicents,
  freeUntilFromDate,
  millicentsToCents,
  saveAiPricing,
  saveVendorAiOverride,
} from "./ai-pricing";
import { mockSb, UUID } from "./test-utils";

const valid = {
  metroSlug: null,
  includedAgentReplies: 150,
  includedChatReplies: 500,
  agentReplyPriceMillicents: 2000,
  chatReplyPriceMillicents: 200,
  costFloorPct: 120,
  overageFreeUntil: null,
  freePeriodCapAgentReplies: 600,
};

describe("cents ↔ millicents", () => {
  it("parses cents with up to 3 decimals", () => {
    expect(centsToMillicents("2")).toBe(2000);
    expect(centsToMillicents("0.2")).toBe(200);
    expect(centsToMillicents("1.25¢")).toBe(1250);
    expect(centsToMillicents("two")).toBeNaN();
    expect(centsToMillicents("-1")).toBeNaN();
  });
  it("shows millicents as cents", () => {
    expect(millicentsToCents(2000)).toBe("2");
    expect(millicentsToCents(200)).toBe("0.2");
  });
});

describe("freeUntilFromDate", () => {
  it("is midnight Eastern, null when empty", () => {
    expect(freeUntilFromDate("2027-01-01")).toBe("2027-01-01T05:00:00.000Z");
    expect(freeUntilFromDate(" ")).toBeNull();
    expect(freeUntilFromDate("Jan 1")).toBe("invalid");
  });
});

describe("saveAiPricing", () => {
  it("updates the default row's AI settings and records who", async () => {
    const { sb, called } = mockSb({ pricing_config: { data: [{ metro_slug: null }] } });
    expect(await saveAiPricing(sb, "admin1", { ...valid, overageFreeUntil: "2027-01-01T05:00:00.000Z" })).toEqual({
      ok: true,
      data: { saved: "default" },
    });
    expect(called("pricing_config", "update")[0].args[0]).toMatchObject({
      ai_included_agent_replies: 150,
      ai_agent_reply_price_millicents: 2000,
      ai_overage_free_until: "2027-01-01T05:00:00.000Z",
      updated_by: "admin1",
    });
    expect(called("pricing_config", "is")[0].args).toEqual(["metro_slug", null]);
  });

  it("needs the metro row to exist", async () => {
    const { sb } = mockSb({ pricing_config: { data: [] } });
    expect(await saveAiPricing(sb, "a", { ...valid, metroSlug: "charlotte-nc" })).toEqual({
      ok: false,
      error: "Save this metro's prices first, then its AI settings.",
    });
  });

  it("refuses values the database would refuse", async () => {
    const { sb } = mockSb();
    expect((await saveAiPricing(sb, "a", { ...valid, includedAgentReplies: -1 })).ok).toBe(false);
    expect((await saveAiPricing(sb, "a", { ...valid, agentReplyPriceMillicents: 200_000 })).ok).toBe(false);
    expect((await saveAiPricing(sb, "a", { ...valid, overageFreeUntil: "soon" })).ok).toBe(false);
  });
});

describe("saveVendorAiOverride", () => {
  it("upserts an override", async () => {
    const { sb, called } = mockSb({ vendor_ai_overrides: {} });
    const r = await saveVendorAiOverride(sb, "admin1", {
      vendorId: UUID,
      includedAgentReplies: 500,
      includedChatReplies: null,
      note: "pilot",
      expiresAt: null,
    });
    expect(r).toEqual({ ok: true, data: { saved: UUID } });
    expect(called("vendor_ai_overrides", "upsert")[0].args[0]).toMatchObject({ vendor_id: UUID, included_agent_replies: 500, set_by: "admin1" });
  });

  it("removes it when both counts are empty", async () => {
    const { sb, called } = mockSb({ vendor_ai_overrides: {} });
    const r = await saveVendorAiOverride(sb, "a", { vendorId: UUID, includedAgentReplies: null, includedChatReplies: null, note: "", expiresAt: null });
    expect(r).toEqual({ ok: true, data: { removed: UUID } });
    expect(called("vendor_ai_overrides", "delete")).toHaveLength(1);
  });
});
