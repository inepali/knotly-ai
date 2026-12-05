import { describe, it, expect, vi } from "vitest";
import { openBilling, rotateWidgetKey, saveWidget, startWebsiteAssistant } from "./website-assistant";
import { mockSb, UUID } from "./test-utils";

const pricing = { data: [{ website_assistant_cents: 1900, website_assistant_trial_days: 14 }] };
const deps = () => ({ createSession: vi.fn(async () => ({ ok: true as const, url: "https://checkout.stripe.com/x" })), siteUrl: "https://knotly.test" });

describe("startWebsiteAssistant", () => {
  it("starts checkout with the trial for a first-time vendor", async () => {
    const { sb } = mockSb({ vendor_subscriptions: { data: [] }, vendors: { data: { stripe_customer_id: null } }, profiles: { data: { email: "v@x.com" } } }, pricing);
    const d = deps();
    const r = await startWebsiteAssistant(sb, UUID, d);
    expect(r).toEqual({ ok: true, data: { url: "https://checkout.stripe.com/x" } });
    expect(d.createSession).toHaveBeenCalledWith(expect.objectContaining({ priceCents: 1900, trialDays: 14, email: "v@x.com", customerId: null }));
  });

  it("gives no second trial", async () => {
    const { sb } = mockSb({ vendor_subscriptions: { data: [{ status: "canceled" }] }, vendors: { data: { stripe_customer_id: "cus_1" } }, profiles: { data: null } }, pricing);
    const d = deps();
    await startWebsiteAssistant(sb, UUID, d);
    expect(d.createSession).toHaveBeenCalledWith(expect.objectContaining({ trialDays: 0, customerId: "cus_1" }));
  });

  it("needs no checkout while it's free for the launch", async () => {
    const { sb } = mockSb({}, { data: true });
    const d = deps();
    expect(await startWebsiteAssistant(sb, UUID, d)).toMatchObject({ ok: false });
    expect(d.createSession).not.toHaveBeenCalled();
  });

  it("refuses when the add-on is already on", async () => {
    const { sb } = mockSb({ vendor_subscriptions: { data: [{ status: "trialing" }] }, vendors: { data: null }, profiles: { data: null } }, pricing);
    const d = deps();
    expect((await startWebsiteAssistant(sb, UUID, d)).ok).toBe(false);
    expect(d.createSession).not.toHaveBeenCalled();
  });
});

describe("openBilling", () => {
  it("needs a Stripe customer", async () => {
    const { sb } = mockSb({ vendors: { data: { stripe_customer_id: null } } });
    expect((await openBilling(sb, UUID, { createPortal: vi.fn(), siteUrl: "https://knotly.test" })).ok).toBe(false);
  });
  it("opens the portal", async () => {
    const { sb } = mockSb({ vendors: { data: { stripe_customer_id: "cus_1" } } });
    const createPortal = vi.fn(async () => ({ ok: true as const, url: "https://billing.stripe.com/p" }));
    expect(await openBilling(sb, UUID, { createPortal, siteUrl: "https://knotly.test" })).toEqual({ ok: true, data: { url: "https://billing.stripe.com/p" } });
    expect(createPortal).toHaveBeenCalledWith("cus_1", "https://knotly.test/vendor/dashboard/agent");
  });
});


describe("saveWidget", () => {
  it("normalizes domains and keeps the existing key", async () => {
    const { sb, calls } = mockSb({ vendor_widgets: { data: { key: "vw_AAAAAAAAAAAAAAAAAAAAAAAA" } } });
    const r = await saveWidget(sb, UUID, { domains: ["https://www.Smith.com/x", "smith.com", ""], color: "#112233", position: "left" });
    expect(r).toEqual({ ok: true, data: { key: "vw_AAAAAAAAAAAAAAAAAAAAAAAA", domains: ["smith.com"] } });
    expect(calls.find((c) => c.method === "upsert")?.args[0]).toMatchObject({ allowed_domains: ["smith.com"], greeting: null });
  });
  it("rejects a bad domain", async () => {
    const { sb } = mockSb({ vendor_widgets: { data: null } });
    expect((await saveWidget(sb, UUID, { domains: ["nope"], color: "#112233", position: "right" })).ok).toBe(false);
  });
  it("can't rotate a key that doesn't exist yet", async () => {
    const { sb } = mockSb({ vendor_widgets: { data: [] } });
    expect((await rotateWidgetKey(sb, UUID)).ok).toBe(false);
  });
});
