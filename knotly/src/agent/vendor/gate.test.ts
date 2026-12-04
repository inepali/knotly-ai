// src/agent/vendor/gate.test.ts
import { describe, it, expect } from "vitest";
import { gate } from "./gate";
import { priceQuote } from "./pricing";
import { makeCtx, quote } from "./fixtures";

const run = (d: ReturnType<typeof quote>, ctx = makeCtx()) =>
  gate(d, ctx, priceQuote(d, ctx));

describe("policy gate", () => {
  it("sends a normal estimate at level 2", () => {
    expect(run(quote("signature")).pass).toBe(true);
  });
  it("escalates everything at level 0 (Shadow)", () => {
    const ctx = makeCtx({
      settings: { ...makeCtx().settings, autonomy_level: 0 },
    });
    expect(run(quote("signature"), ctx).violations).toContain("autonomy_level");
  });
  it("blocks a total under the price floor", () => {
    const ctx = makeCtx({
      packages: [
        {
          id: "mini",
          name: "Mini",
          description: null,
          price: 2000,
          inclusions: [],
        },
      ],
    });
    expect(run(quote("mini"), ctx).violations).toContain("price_floor");
  });
  it("needs level 3 for any discount, and never above the max", () => {
    expect(run(quote("signature", 5)).violations).toContain(
      "discount_needs_level_3"
    );
    const l3 = makeCtx({
      settings: { ...makeCtx().settings, autonomy_level: 3 },
    });
    expect(run(quote("signature", 5), l3).pass).toBe(true);
    expect(run(quote("signature", 20), l3).violations).toContain(
      "max_discount"
    );
  });
  it("blocks invented packages", () => {
    expect(run(quote("platinum-deluxe")).violations).toContain(
      "invalid_package"
    );
  });
  it("respects always-review, calendar, and service area", () => {
    expect(
      run(
        quote("signature"),
        makeCtx({ wedding: { ...makeCtx().wedding, guest_count: 300 } })
      ).violations
    ).toContain("always_review");
    expect(
      run(quote("signature"), makeCtx({ dateStatus: "full" })).violations
    ).toContain("date_unavailable");
    expect(
      run(quote("signature"), makeCtx({ distanceMiles: 140 })).violations
    ).toContain("service_area");
  });
  it("escalates sensitive messages and human claims", () => {
    expect(
      run(
        quote("signature"),
        makeCtx({ lastCoupleMessage: "We want a refund" })
      ).violations
    ).toContain("sensitive");
    expect(
      run(quote("signature", 0, { message: "I'm a real person, promise!" }))
        .violations
    ).toContain("human_claim");
  });
  it("escalates low confidence even when rules pass", () => {
    expect(
      run(quote("signature", 0, { confidence: 0.4 })).violations
    ).toContain("low_confidence");
  });
});

describe("service area (primary + extra reach)", () => {
  const far = (o: Parameters<typeof makeCtx>[0] = {}) =>
    makeCtx({
      distanceMiles: 82,
      outOfArea: true,
      serviceArea: {
        primaryMiles: 60,
        reachMiles: 100,
        homeCity: "Charlotte, NC",
        travelFeeCents: 15000,
        accommodationFeeCents: 18000,
        accommodationAfterMiles: 75,
      },
      ...o,
    });

  it("never lets the agent answer an out-of-area lead alone, even a decline", () => {
    expect(run(quote("signature"), far()).violations).toContain("service_area");
    const decline = { ...quote("signature"), responseType: "decline" as const, quote: null };
    expect(gate(decline, far(), null).violations).toContain("service_area");
  });

  it("adds the fixed travel fee past primary coverage, and accommodation past its own distance", () => {
    const p = priceQuote(quote("signature"), far())!;
    expect(p.lines).toContainEqual({ label: "Travel fee", amount: 150 });
    expect(p.lines).toContainEqual({ label: "Accommodation", amount: 180 });
    expect(p.total).toBe(4800 + 150 + 180);
  });

  it("charges the same travel fee at 61 and 100 miles, and none within coverage", () => {
    const at = (miles: number) =>
      priceQuote(quote("signature"), far({ distanceMiles: miles, outOfArea: miles > 60 }))!.lines.find((l) => l.label === "Travel fee");
    expect(at(61)?.amount).toBe(150);
    expect(at(100)?.amount).toBe(150);
    expect(at(40)).toBeUndefined();
    expect(at(70)?.amount).toBe(150);
    expect(priceQuote(quote("signature"), far({ distanceMiles: 70 }))!.lines.find((l) => l.label === "Accommodation")).toBeUndefined();
  });

  it("uses the vendor's per-estimate fees when given (null leaves a fee off)", () => {
    const p = priceQuote(quote("signature"), far(), { travel: 200, accommodation: null })!;
    expect(p.lines).toContainEqual({ label: "Travel fee", amount: 200 });
    expect(p.lines.find((l) => l.label === "Accommodation")).toBeUndefined();
  });

  it("adds nothing when the vendor set no fees", () => {
    const p = priceQuote(quote("signature"), far({ serviceArea: { ...far().serviceArea, travelFeeCents: null, accommodationFeeCents: null } }))!;
    expect(p.lines).toEqual([{ label: "Signature package", amount: 4800 }]);
  });
});
