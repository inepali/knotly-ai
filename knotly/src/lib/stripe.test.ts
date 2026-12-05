import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { checkoutSessionBody, walletReloadSessionBody, websiteAssistantSessionBody, NO_REFUND_NOTICE } from "./stripe";

describe("checkoutSessionBody", () => {
  it("builds Stripe's nested form fields from the cart", () => {
    const f = checkoutSessionBody({
      cart: { keys: ["website"], lines: [{ key: "website", name: "Wedding Website", amount_cents: 500 }], total_cents: 500, addedForYou: [] },
      projectId: "p1",
      email: "a@b.co",
      successUrl: "https://s",
      cancelUrl: "https://c",
    });
    expect(f.get("mode")).toBe("payment");
    expect(f.get("automatic_tax[enabled]")).toBe("true");
    expect(f.get("metadata[keys]")).toBe("website");
    expect(f.get("line_items[0][price_data][unit_amount]")).toBe("500");
    expect(f.get("line_items[0][price_data][product_data][name]")).toBe("Knotly · Wedding Website");
    expect(f.get("customer_email")).toBe("a@b.co");
  });
});

describe("walletReloadSessionBody", () => {
  it("charges $20 steps with tax on top and tags the webhook", () => {
    const f = walletReloadSessionBody({ vendorId: "v1", steps: 2, stepCents: 2000, email: "v@b.co", successUrl: "https://s", cancelUrl: "https://c" });
    expect(f.get("mode")).toBe("payment");
    expect(f.get("automatic_tax[enabled]")).toBe("true");
    expect(f.get("billing_address_collection")).toBe("required");
    expect(f.get("line_items[0][quantity]")).toBe("2");
    expect(f.get("line_items[0][price_data][unit_amount]")).toBe("2000");
    expect(f.get("line_items[0][price_data][tax_behavior]")).toBe("exclusive");
    expect(f.get("metadata[type]")).toBe("wallet_reload");
    expect(f.get("metadata[vendor_id]")).toBe("v1");
    expect(f.get("payment_intent_data[metadata][vendor_id]")).toBe("v1");
    expect(f.get("client_reference_id")).toBe("v1");
    expect(f.get("custom_text[submit][message]")).toBe(NO_REFUND_NOTICE);
  });
});

describe("websiteAssistantSessionBody", () => {
  const base = { vendorId: "v1", priceCents: 1900, successUrl: "https://k/s", cancelUrl: "https://k/c" };
  it("is a monthly subscription with the trial and tagged metadata", () => {
    const f = websiteAssistantSessionBody({ ...base, trialDays: 14, email: "v@x.com" });
    expect(f.get("mode")).toBe("subscription");
    expect(f.get("line_items[0][price_data][unit_amount]")).toBe("1900");
    expect(f.get("line_items[0][price_data][recurring][interval]")).toBe("month");
    expect(f.get("subscription_data[trial_period_days]")).toBe("14");
    expect(f.get("subscription_data[metadata][type]")).toBe("website_assistant");
    expect(f.get("subscription_data[metadata][vendor_id]")).toBe("v1");
    expect(f.get("customer_email")).toBe("v@x.com");
  });
  it("reuses the customer and skips a second trial", () => {
    const f = websiteAssistantSessionBody({ ...base, trialDays: 0, customerId: "cus_1", email: "v@x.com" });
    expect(f.get("customer")).toBe("cus_1");
    expect(f.has("customer_email")).toBe(false);
    expect(f.has("subscription_data[trial_period_days]")).toBe(false);
  });
});

