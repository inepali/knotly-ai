import { describe, expect, it } from "vitest";
import { aiUsageView, priceLabel, type AiAllowance } from "./ai-allowance-view";

const base: AiAllowance = {
  included_agent: 150,
  included_chat: 500,
  included_widget: 0,
  agent_price_millicents: 2000,
  chat_price_millicents: 200,
  cost_floor_pct: 120,
  free_until: null,
  free_cap_agent: 600,
  agent_used: 0,
  chat_used: 0,
  widget_used: 0,
  charged_cents: 0,
  waived_replies: 0,
};

describe("priceLabel", () => {
  it("shows cents and dollars", () => {
    expect(priceLabel(2000)).toBe("2¢");
    expect(priceLabel(200)).toBe("0.2¢");
    expect(priceLabel(1500)).toBe("1.5¢");
    expect(priceLabel(150000)).toBe("$1.50");
  });
});

describe("aiUsageView", () => {
  it("counts usage against the included replies", () => {
    const v = aiUsageView({ ...base, agent_used: 160, chat_used: 50 });
    expect(v.agent).toEqual({ used: 160, included: 150, over: 10, pct: 100 });
    expect(v.chat).toEqual({ used: 50, included: 500, over: 0, pct: 10 });
    expect(v.extra).toMatch(/2¢ .* 0\.2¢/);
  });

  it("says overage is free during the launch period", () => {
    const v = aiUsageView({ ...base, free_until: "2027-01-01T05:00:00Z" }, new Date("2026-12-20T12:00:00Z"));
    expect(v.freeNow).toBe(true);
    expect(v.extra).toMatch(/free until Jan 1/);
  });

  it("shows website replies only with the add-on (or past use)", () => {
    expect(aiUsageView(base).widget).toBeNull();
    expect(aiUsageView({ ...base, included_widget: 1000, widget_used: 12 }).widget).toMatchObject({ used: 12, included: 1000 });
  });

  it("handles zero included replies", () => {
    expect(aiUsageView({ ...base, included_agent: 0, agent_used: 3 }).agent.pct).toBe(100);
  });
});
