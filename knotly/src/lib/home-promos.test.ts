import { describe, expect, it } from "vitest";
import { PromoInput, applyFounderTokens, isLive, promoStatus, toBlocks, type HomePromo } from "./home-promos";

const promo = (over: Partial<HomePromo> = {}): HomePromo => ({
  id: Math.random().toString(36).slice(2),
  template: "bar",
  kind: "announcement",
  badge: null,
  headline: "Hello",
  body: null,
  big_value: null,
  promo_code: null,
  cta_label: null,
  cta_href: null,
  starts_at: null,
  ends_at: null,
  show_countdown: false,
  dismissible: false,
  active: true,
  sort_order: 100,
  updated_at: null,
  ...over,
});

const now = new Date("2026-12-12T12:00:00Z");

describe("isLive / promoStatus", () => {
  it("needs the switch on and now inside the window", () => {
    expect(isLive(promo(), now)).toBe(true);
    expect(isLive(promo({ active: false }), now)).toBe(false);
    expect(isLive(promo({ starts_at: "2026-12-13T00:00:00Z" }), now)).toBe(false);
    expect(isLive(promo({ ends_at: "2026-12-12T12:00:00Z" }), now)).toBe(false);
    expect(isLive(promo({ starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z" }), now)).toBe(true);
  });

  it("labels off, scheduled, ended and live", () => {
    expect(promoStatus(promo({ active: false }), now)).toBe("off");
    expect(promoStatus(promo({ starts_at: "2026-12-20T00:00:00Z" }), now)).toBe("scheduled");
    expect(promoStatus(promo({ ends_at: "2026-12-01T00:00:00Z" }), now)).toBe("ended");
    expect(promoStatus(promo(), now)).toBe("live");
  });
});

describe("toBlocks", () => {
  it("groups card promos into one strip where the first card sits", () => {
    const a = promo({ template: "bar" });
    const c1 = promo({ template: "cards" });
    const b = promo({ template: "spotlight" });
    const c2 = promo({ template: "cards" });
    const blocks = toBlocks([a, c1, b, c2]);
    expect(blocks.map((x) => x.kind)).toEqual(["single", "cards", "single"]);
    expect(blocks[1].kind === "cards" && blocks[1].promos.map((p) => p.id)).toEqual([c1.id, c2.id]);
  });

  it("keeps at most 3 cards and 3 blocks", () => {
    const cards = [1, 2, 3, 4].map(() => promo({ template: "cards" }));
    const strip = toBlocks(cards);
    expect(strip).toHaveLength(1);
    expect(strip[0].kind === "cards" && strip[0].promos).toHaveLength(3);
    expect(toBlocks([1, 2, 3, 4, 5].map(() => promo()))).toHaveLength(3);
  });

  it("is empty with no live promos", () => {
    expect(toBlocks([])).toEqual([]);
  });
});

describe("PromoInput", () => {
  const base = { template: "bar", kind: "announcement", headline: "Now in Raleigh" } as const;

  it("accepts a minimal promo and blanks empty fields", () => {
    const r = PromoInput.safeParse({ ...base, body: "  ", ctaLabel: "" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.body).toBeNull();
      expect(r.data.ctaLabel).toBeNull();
      expect(r.data.active).toBe(false);
    }
  });

  it("needs a headline", () => {
    expect(PromoInput.safeParse({ ...base, headline: " " }).success).toBe(false);
  });

  it("needs both button label and link, and only safe links", () => {
    expect(PromoInput.safeParse({ ...base, ctaLabel: "Go" }).success).toBe(false);
    expect(PromoInput.safeParse({ ...base, ctaLabel: "Go", ctaHref: "/for-vendors" }).success).toBe(true);
    expect(PromoInput.safeParse({ ...base, ctaLabel: "Go", ctaHref: "https://bigdaystory.com" }).success).toBe(true);
    expect(PromoInput.safeParse({ ...base, ctaLabel: "Go", ctaHref: "//evil.com" }).success).toBe(false);
    expect(PromoInput.safeParse({ ...base, ctaLabel: "Go", ctaHref: "javascript:alert(1)" }).success).toBe(false);
    expect(PromoInput.safeParse({ ...base, ctaLabel: "Go", ctaHref: "http://x.com" }).success).toBe(false);
  });

  it("checks dates, countdown and the big number", () => {
    expect(PromoInput.safeParse({ ...base, startsAt: "2026-12-20T00:00:00Z", endsAt: "2026-12-19T00:00:00Z" }).success).toBe(false);
    expect(PromoInput.safeParse({ ...base, template: "spotlight", showCountdown: true }).success).toBe(false);
    expect(PromoInput.safeParse({ ...base, template: "spotlight", showCountdown: true, endsAt: "2026-12-20T00:00:00Z" }).success).toBe(true);
    expect(PromoInput.safeParse({ ...base, template: "big_number" }).success).toBe(false);
    expect(PromoInput.safeParse({ ...base, template: "big_number", bigValue: "$0" }).success).toBe(true);
  });

  it("rejects odd promo codes", () => {
    expect(PromoInput.safeParse({ ...base, template: "spotlight", promoCode: "KNOT 50" }).success).toBe(false);
    expect(PromoInput.safeParse({ ...base, template: "spotlight", promoCode: "KNOT50" }).success).toBe(true);
  });
});

describe("applyFounderTokens", () => {
  const spots = { limit: 100, taken: 37, left: 63 };

  it("fills the live count and leaves other promos alone", () => {
    const a = promo({ headline: "Only {founder_spots_left} of {founder_limit} Founder spots left", badge: "{founder_spots_left} left" });
    const b = promo({ headline: "Plain news" });
    const out = applyFounderTokens([a, b], spots);
    expect(out.map((p) => p.headline)).toEqual(["Only 63 of 100 Founder spots left", "Plain news"]);
    expect(out[0].badge).toBe("63 left");
  });

  it("hides a counting promo when spots are gone or can't be read", () => {
    const a = promo({ body: "{founder_spots_left} spots left" });
    expect(applyFounderTokens([a], { ...spots, left: 0 })).toEqual([]);
    expect(applyFounderTokens([a], null)).toEqual([]);
    expect(applyFounderTokens([promo()], null)).toHaveLength(1);
  });
});
