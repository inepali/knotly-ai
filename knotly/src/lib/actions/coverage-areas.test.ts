import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { addCoverageArea, keepCoverageArea, removeCoverageArea } from "./coverage-areas";
import { mockSb, UUID } from "./test-utils";
import { addItemBody, coverageCheckoutSessionBody, parseSubscription, type CoverageStripe } from "@/lib/stripe";
import { handleStripeEvent } from "@/lib/stripe-webhook";

const PRICE = { list_price_cents: 900, discount_pct: 0, price_cents: 900 };
const SUB = { stripe_subscription_id: "sub_1", status: "active", current_period_end: "2027-01-12T00:00:00Z", cancel_at_period_end: false };

function fakeStripe(over: Partial<CoverageStripe> = {}) {
  const s = {
    createCheckout: vi.fn(async () => ({ ok: true as const, url: "https://checkout.stripe.com/x" })),
    getSubscription: vi.fn(async () => ({
      ok: true as const,
      data: { id: "sub_1", status: "active", cancel_at_period_end: false, current_period_end: 1799712000, items: [{ id: "si_old", product: "prod_1" }] },
    })),
    addItem: vi.fn(async () => ({ ok: true as const, data: { itemId: "si_new" } })),
    deleteItem: vi.fn(async () => ({ ok: true as const, data: null })),
    setCancelAtPeriodEnd: vi.fn(async () => ({ ok: true as const, data: null })),
    ...over,
  };
  return s as unknown as CoverageStripe & typeof s;
}

const metroTables = (sub: unknown) => ({
  vendors: { data: { id: UUID, stripe_customer_id: "cus_1" } },
  pricing_config: { data: { coverage_max_areas: 5, coverage_city_max_radius: 50, coverage_founder_discount_pct: 50 } },
  metros: { data: { slug: "columbia-sc", label: "Columbia, SC", name: "Columbia", state: "SC", active: true, coverage_enabled: true } },
  // closeEnded, clear abandoned pending, count, duplicate check, insert, activate
  vendor_coverage_areas: [{}, {}, { count: 0 }, { data: null }, { data: { id: "area_1" } }, {}],
  vendor_subscriptions: { data: sub },
  profiles: { data: { email: "v@test.invalid" } },
});

describe("addCoverageArea", () => {
  it("sends the first area to Stripe Checkout, pending until the webhook", async () => {
    const { sb, calls } = mockSb(metroTables(null), { data: [PRICE] });
    const stripe = fakeStripe();
    const r = await addCoverageArea(sb, sb, UUID, { kind: "metro", metroSlug: "columbia-sc" }, { stripe, siteUrl: "https://k.test" });
    expect(r).toEqual({ ok: true, data: { areaId: "area_1", url: "https://checkout.stripe.com/x", label: "Columbia, SC metro" } });
    expect(stripe.createCheckout).toHaveBeenCalledWith(expect.objectContaining({ areaId: "area_1", priceCents: 900, customerId: "cus_1" }));
    const insert = calls.find((c) => c.table === "vendor_coverage_areas" && c.method === "insert")?.args[0] as Record<string, unknown>;
    expect(insert).toMatchObject({ status: "pending", kind: "metro", metro_slug: "columbia-sc", price_cents: 900 });
    expect(stripe.addItem).not.toHaveBeenCalled();
  });

  it("adds later areas to the subscription, charging the rest of the period now", async () => {
    const { sb, calls } = mockSb(metroTables(SUB), { data: [PRICE] });
    const stripe = fakeStripe();
    const r = await addCoverageArea(sb, sb, UUID, { kind: "metro", metroSlug: "columbia-sc" }, { stripe, siteUrl: "https://k.test" });
    expect(r.ok && r.data.url).toBe(null);
    expect(stripe.addItem).toHaveBeenCalledWith({ subscriptionId: "sub_1", productId: "prod_1", priceCents: 900, areaId: "area_1", proration: "always_invoice" });
    const updates = calls.filter((c) => c.table === "vendor_coverage_areas" && c.method === "update").map((c) => c.args[0]);
    expect(updates).toContainEqual(expect.objectContaining({ status: "active", stripe_item_id: "si_new" }));
  });

  it("adds nothing when the price differs from the one shown", async () => {
    const { sb, calls } = mockSb(metroTables(SUB), { data: [{ list_price_cents: 1500, discount_pct: 0, price_cents: 1500 }] });
    const stripe = fakeStripe();
    const r = await addCoverageArea(sb, sb, UUID, { kind: "metro", metroSlug: "columbia-sc", expectedPriceCents: 900 }, { stripe, siteUrl: "x" });
    expect(r).toMatchObject({ ok: false, error: "PRICE_CHANGED", priceCents: 1500 });
    expect(calls.some((c) => c.table === "vendor_coverage_areas" && c.method === "insert")).toBe(false);
    expect(stripe.addItem).not.toHaveBeenCalled();
  });

  it("drops the pending area when the card is declined", async () => {
    const { sb, calls } = mockSb(metroTables(SUB), { data: [PRICE] });
    const stripe = fakeStripe({ addItem: vi.fn(async () => ({ ok: false as const, error: "Your card was declined." })) });
    const r = await addCoverageArea(sb, sb, UUID, { kind: "metro", metroSlug: "columbia-sc" }, { stripe, siteUrl: "x" });
    expect(r).toEqual({ ok: false, error: "Your card was declined." });
    expect(calls.filter((c) => c.table === "vendor_coverage_areas" && c.method === "delete").length).toBeGreaterThanOrEqual(2);
  });

  it("refuses a metro that isn't offered", async () => {
    const t = metroTables(SUB);
    const { sb } = mockSb({ ...t, metros: { data: { ...t.metros.data, coverage_enabled: false } } }, { data: [PRICE] });
    const r = await addCoverageArea(sb, sb, UUID, { kind: "metro", metroSlug: "columbia-sc" }, { stripe: fakeStripe(), siteUrl: "x" });
    expect(r).toEqual({ ok: false, error: "That metro isn't offered as a coverage area right now." });
  });

  it("stops at the area limit", async () => {
    const t = metroTables(SUB);
    const { sb } = mockSb({ ...t, vendor_coverage_areas: [{}, {}, { count: 5 }] }, { data: [PRICE] });
    const r = await addCoverageArea(sb, sb, UUID, { kind: "metro", metroSlug: "columbia-sc" }, { stripe: fakeStripe(), siteUrl: "x" });
    expect(r).toEqual({ ok: false, error: "You can have up to 5 coverage areas." });
  });
});

const area = (over: Record<string, unknown> = {}) => ({
  id: "area_1",
  vendor_id: UUID,
  kind: "metro",
  metro_slug: "columbia-sc",
  label: "Columbia, SC metro",
  status: "active",
  price_cents: 900,
  list_price_cents: 900,
  discount_pct: 0,
  stripe_item_id: "si_area",
  granted_by: null,
  ends_at: null,
  ...over,
});

describe("removeCoverageArea", () => {
  it("removes the item with no credit and keeps the area until the period ends", async () => {
    const { sb, calls } = mockSb({ vendor_coverage_areas: [{ data: area() }, {}], vendor_subscriptions: { data: SUB } });
    const stripe = fakeStripe({
      getSubscription: vi.fn(async () => ({
        ok: true as const,
        data: { id: "sub_1", status: "active", cancel_at_period_end: false, current_period_end: 1799712000, items: [{ id: "si_area", product: "p" }, { id: "si_x", product: "p" }] },
      })),
    });
    const r = await removeCoverageArea(sb, UUID, { areaId: "123e4567-e89b-42d3-a456-426614174001" }, { stripe, siteUrl: "x" });
    expect(r.ok).toBe(true);
    expect(stripe.deleteItem).toHaveBeenCalledWith("si_area");
    expect(stripe.setCancelAtPeriodEnd).not.toHaveBeenCalled();
    const upd = calls.find((c) => c.table === "vendor_coverage_areas" && c.method === "update")?.args[0];
    expect(upd).toMatchObject({ status: "ending", ends_at: new Date(1799712000 * 1000).toISOString(), stripe_item_id: null });
  });

  it("sets the subscription to end when it was the last area", async () => {
    const { sb, calls } = mockSb({ vendor_coverage_areas: [{ data: area() }, {}], vendor_subscriptions: { data: SUB } });
    const stripe = fakeStripe({
      getSubscription: vi.fn(async () => ({
        ok: true as const,
        data: { id: "sub_1", status: "active", cancel_at_period_end: false, current_period_end: 1799712000, items: [{ id: "si_area", product: "p" }] },
      })),
    });
    await removeCoverageArea(sb, UUID, { areaId: "123e4567-e89b-42d3-a456-426614174001" }, { stripe, siteUrl: "x" });
    expect(stripe.setCancelAtPeriodEnd).toHaveBeenCalledWith("sub_1", true);
    expect(stripe.deleteItem).not.toHaveBeenCalled();
    const upd = calls.find((c) => c.table === "vendor_coverage_areas" && c.method === "update")?.args[0];
    expect(upd).toMatchObject({ status: "ending", stripe_item_id: "si_area" });
  });
});

describe("keepCoverageArea", () => {
  it("re-adds the item at the locked price from the next invoice", async () => {
    const ending = area({ status: "ending", ends_at: "2099-01-12T00:00:00Z", stripe_item_id: null, price_cents: 450 });
    const { sb } = mockSb({
      vendor_coverage_areas: [{ data: ending }, {}],
      metros: { data: { active: true, coverage_enabled: true } },
      vendor_subscriptions: { data: SUB },
    });
    const stripe = fakeStripe();
    const r = await keepCoverageArea(sb, UUID, { areaId: "123e4567-e89b-42d3-a456-426614174001" }, { stripe, siteUrl: "x" });
    expect(r.ok).toBe(true);
    expect(stripe.addItem).toHaveBeenCalledWith(expect.objectContaining({ priceCents: 450, proration: "none" }));
  });
});

describe("Stripe bodies", () => {
  it("checkout is a monthly subscription tied to the area", () => {
    const b = coverageCheckoutSessionBody({ vendorId: "v1", areaId: "a1", label: "Columbia, SC metro", priceCents: 900, successUrl: "s", cancelUrl: "c" });
    expect(b.get("mode")).toBe("subscription");
    expect(b.get("subscription_data[metadata][area_id]")).toBe("a1");
    expect(b.get("subscription_data[metadata][type]")).toBe("coverage_areas");
    expect(b.get("line_items[0][price_data][recurring][interval]")).toBe("month");
    expect(b.get("line_items[0][price_data][unit_amount]")).toBe("900");
  });

  it("a new area must be paid for; a kept one waits for the next invoice", () => {
    const now = addItemBody({ subscriptionId: "sub_1", productId: "prod_1", priceCents: 900, areaId: "a1", proration: "always_invoice" });
    expect(now.get("payment_behavior")).toBe("error_if_incomplete");
    expect(now.get("price_data[product]")).toBe("prod_1");
    const later = addItemBody({ subscriptionId: "sub_1", productId: "prod_1", priceCents: 900, areaId: "a1", proration: "none" });
    expect(later.get("proration_behavior")).toBe("none");
    expect(later.has("payment_behavior")).toBe(false);
  });

  it("reads the period end from items on newer API versions", () => {
    const s = parseSubscription({ id: "sub_1", status: "active", items: { data: [{ id: "si_1", current_period_end: 123, price: { product: "prod_1" } }] } });
    expect(s).toEqual({ id: "sub_1", status: "active", cancel_at_period_end: false, current_period_end: 123, items: [{ id: "si_1", product: "prod_1" }] });
  });
});

describe("coverage subscription webhook", () => {
  const sub = (type: string, over: Record<string, unknown> = {}) => ({
    id: "evt_c",
    type,
    data: {
      object: {
        id: "sub_1",
        customer: "cus_1",
        status: "active",
        metadata: { type: "coverage_areas", vendor_id: "v1", area_id: "a1" },
        items: { data: [{ id: "si_1", current_period_end: 1799712000 }] },
        ...over,
      },
    },
  });

  it("turns the first area on and records its item", async () => {
    const { sb, calls } = mockSb({ stripe_events: {}, vendor_subscriptions: {}, vendors: {}, vendor_coverage_areas: {} });
    expect(await handleStripeEvent(sb, sub("customer.subscription.created"))).toBe("granted");
    expect(calls.find((c) => c.table === "vendor_subscriptions" && c.method === "upsert")?.args[0]).toMatchObject({ product: "coverage_areas" });
    expect(calls.find((c) => c.table === "vendor_coverage_areas" && c.method === "update")?.args[0]).toMatchObject({
      status: "active",
      stripe_item_id: "si_1",
    });
  });

  it("leaves the area pending while the first payment is incomplete", async () => {
    const { sb, calls } = mockSb({ stripe_events: {}, vendor_subscriptions: {}, vendors: {}, vendor_coverage_areas: {} });
    await handleStripeEvent(sb, sub("customer.subscription.created", { status: "incomplete" }));
    expect(calls.some((c) => c.table === "vendor_coverage_areas")).toBe(false);
  });

  it("ends every billed area when the subscription ends", async () => {
    const { sb, calls } = mockSb({ stripe_events: {}, vendor_subscriptions: {}, vendors: {}, vendor_coverage_areas: {} });
    expect(await handleStripeEvent(sb, sub("customer.subscription.deleted"))).toBe("revoked");
    expect(calls.find((c) => c.table === "vendor_coverage_areas" && c.method === "update")?.args[0]).toMatchObject({ status: "ended" });
    expect(calls.some((c) => c.table === "vendor_coverage_areas" && c.method === "is" && c.args[0] === "granted_by")).toBe(true);
  });
});
