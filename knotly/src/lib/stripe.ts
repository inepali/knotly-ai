// src/lib/stripe.ts — the two Stripe calls Knotly needs, over Stripe's REST API (no SDK).
// STRIPE_SECRET_KEY stays on the server; prices always come from our catalog, never the browser.
import "server-only";
import type { Cart } from "./addons";

const API = "https://api.stripe.com/v1";
// Stripe Tax product code for electronically supplied services.
const TAX_CODE = "txcd_10000000";

/** Stripe wants nested form fields: line_items[0][price_data][currency]=usd. */
export function toForm(obj: Record<string, unknown>, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") toForm(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export type CheckoutParams = {
  cart: Cart;
  projectId: string;
  email?: string | null;
  successUrl: string;
  cancelUrl: string;
};

export function checkoutSessionBody({ cart, projectId, email, successUrl, cancelUrl }: CheckoutParams) {
  return toForm({
    mode: "payment",
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: projectId,
    customer_email: email ?? undefined,
    billing_address_collection: "required",
    automatic_tax: { enabled: true },
    metadata: { project_id: projectId, keys: cart.keys.join(",") },
    payment_intent_data: { metadata: { project_id: projectId, keys: cart.keys.join(",") } },
    line_items: Object.fromEntries(
      cart.lines.map((l, i) => [
        i,
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: l.amount_cents,
            tax_behavior: "exclusive",
            product_data: { name: `Knotly · ${l.name}`, tax_code: TAX_CODE, metadata: { addon_key: l.key } },
          },
        },
      ])
    ),
  });
}

export type SessionResult = { ok: true; url: string } | { ok: false; error: string };

/** Create a Checkout Session and return its hosted URL. */
export async function createCheckoutSession(p: CheckoutParams): Promise<SessionResult> {
  return postCheckoutSession(checkoutSessionBody(p));
}

// Vendor wallet reloads (pricing-vendor-wallet-spec.md): $20 steps, Stripe Tax on top, and the
// wallet is credited the pre-tax amount by the webhook (metadata.type = wallet_reload).
export type WalletReloadParams = {
  vendorId: string;
  steps: number; // how many $20 steps
  stepCents: number;
  email?: string | null;
  successUrl: string;
  cancelUrl: string;
};

export const WALLET_RELOAD = "wallet_reload";
export const NO_REFUND_NOTICE = "Wallet credit is non-refundable and has no cash value.";

export function walletReloadSessionBody({ vendorId, steps, stepCents, email, successUrl, cancelUrl }: WalletReloadParams) {
  const metadata = { type: WALLET_RELOAD, vendor_id: vendorId, amount_cents: steps * stepCents };
  return toForm({
    mode: "payment",
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: vendorId,
    customer_email: email ?? undefined,
    billing_address_collection: "required",
    automatic_tax: { enabled: true },
    metadata,
    payment_intent_data: { metadata },
    custom_text: { submit: { message: NO_REFUND_NOTICE } },
    line_items: {
      0: {
        quantity: steps,
        price_data: {
          currency: "usd",
          unit_amount: stepCents,
          tax_behavior: "exclusive",
          product_data: { name: `Knotly wallet credit ($${stepCents / 100})`, tax_code: TAX_CODE },
        },
      },
    },
  });
}

export async function createWalletReloadSession(p: WalletReloadParams): Promise<SessionResult> {
  return postCheckoutSession(walletReloadSessionBody(p));
}

async function postCheckoutSession(body: URLSearchParams): Promise<SessionResult> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return { ok: false, error: "Payments aren't set up yet." };
  const res = await fetch(`${API}/checkout/sessions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as { url?: string; error?: { message?: string } };
  if (!res.ok || !json.url) {
    console.error("stripe checkout failed", res.status, json.error?.message);
    return { ok: false, error: "We couldn't start checkout. Please try again." };
  }
  return { ok: true, url: json.url };
}

/** The Stripe-hosted receipt for a payment (shows tax). Null when Stripe isn't set up or has none. */
export async function fetchReceiptUrl(paymentIntent: string): Promise<string | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !/^pi_[A-Za-z0-9_]+$/.test(paymentIntent)) return null;
  const res = await fetch(`${API}/payment_intents/${paymentIntent}?expand[]=latest_charge`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  const json = (await res.json().catch(() => ({}))) as { latest_charge?: { receipt_url?: string } | string | null };
  const charge = json.latest_charge;
  const url = typeof charge === "object" && charge ? charge.receipt_url : undefined;
  return res.ok && url?.startsWith("https://") ? url : null;
}

// Website Assistant add-on (vendor-website-widget-spec.md): a monthly subscription with a trial.
// The webhook keeps vendor_subscriptions in step (customer.subscription.*, metadata.type).
export const WEBSITE_ASSISTANT = "website_assistant";

export type WebsiteAssistantParams = {
  vendorId: string;
  priceCents: number;
  trialDays: number; // 0 = no trial (the vendor already had one)
  customerId?: string | null;
  email?: string | null;
  successUrl: string;
  cancelUrl: string;
};

export function websiteAssistantSessionBody(p: WebsiteAssistantParams) {
  const metadata = { type: WEBSITE_ASSISTANT, vendor_id: p.vendorId };
  return toForm({
    mode: "subscription",
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
    client_reference_id: p.vendorId,
    customer: p.customerId ?? undefined,
    customer_email: p.customerId ? undefined : (p.email ?? undefined),
    billing_address_collection: "required",
    automatic_tax: { enabled: true },
    payment_method_collection: "always", // card up front, even during the trial
    metadata,
    subscription_data: {
      metadata,
      trial_period_days: p.trialDays > 0 ? p.trialDays : undefined,
    },
    line_items: {
      0: {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: p.priceCents,
          tax_behavior: "exclusive",
          recurring: { interval: "month" },
          product_data: { name: "Knotly Website Assistant", tax_code: TAX_CODE },
        },
      },
    },
  });
}

export async function createWebsiteAssistantSession(p: WebsiteAssistantParams): Promise<SessionResult> {
  return postCheckoutSession(websiteAssistantSessionBody(p));
}

/** Stripe Customer Portal: card, invoices, cancel. */
export async function createBillingPortalSession(customerId: string, returnUrl: string): Promise<SessionResult> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return { ok: false, error: "Payments aren't set up yet." };
  const res = await fetch(`${API}/billing_portal/sessions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: toForm({ customer: customerId, return_url: returnUrl }),
  });
  const json = (await res.json().catch(() => ({}))) as { url?: string; error?: { message?: string } };
  if (!res.ok || !json.url) {
    console.error("stripe portal failed", res.status, json.error?.message);
    return { ok: false, error: "We couldn't open billing right now. Please try again." };
  }
  return { ok: true, url: json.url };
}

// Coverage areas (vendor-coverage-areas-spec.md): one subscription per vendor, one item per area,
// each item at the price the area was added at (price lock). The first area goes through Checkout;
// later areas are added to the subscription (prorated now), and removed ones drop at renewal.
export const COVERAGE_AREAS = "coverage_areas";

export type CoverageCheckoutParams = {
  vendorId: string;
  areaId: string;
  label: string;
  priceCents: number;
  customerId?: string | null;
  email?: string | null;
  successUrl: string;
  cancelUrl: string;
};

export const coverageItemName = (label: string) => `Knotly coverage area · ${label}`.slice(0, 250);

export function coverageCheckoutSessionBody(p: CoverageCheckoutParams) {
  // area_id rides on the subscription so the webhook can tie its first item to the area.
  const metadata = { type: COVERAGE_AREAS, vendor_id: p.vendorId, area_id: p.areaId };
  return toForm({
    mode: "subscription",
    success_url: p.successUrl,
    cancel_url: p.cancelUrl,
    client_reference_id: p.vendorId,
    customer: p.customerId ?? undefined,
    customer_email: p.customerId ? undefined : (p.email ?? undefined),
    billing_address_collection: "required",
    automatic_tax: { enabled: true },
    metadata,
    subscription_data: { metadata },
    line_items: {
      0: {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: p.priceCents,
          tax_behavior: "exclusive",
          recurring: { interval: "month" },
          product_data: { name: coverageItemName(p.label), tax_code: TAX_CODE },
        },
      },
    },
  });
}

export async function createCoverageCheckoutSession(p: CoverageCheckoutParams): Promise<SessionResult> {
  return postCheckoutSession(coverageCheckoutSessionBody(p));
}

export type StripeSubscription = {
  id: string;
  status: string;
  cancel_at_period_end: boolean;
  current_period_end: number | null; // unix seconds
  items: { id: string; product: string }[];
};

type StripeResult<T> = { ok: true; data: T } | { ok: false; error: string };

async function stripeCall(method: "GET" | "POST" | "DELETE", path: string, body?: URLSearchParams): Promise<StripeResult<Record<string, unknown>>> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return { ok: false, error: "Payments aren't set up yet." };
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string; code?: string } };
  if (!res.ok) {
    console.error("stripe", method, path.split("?")[0], res.status, json.error?.message);
    const declined = json.error?.code === "card_declined" || /payment|card/i.test(json.error?.message ?? "");
    return { ok: false, error: declined ? "Your card was declined. Update it in Manage billing and try again." : "Billing didn't go through. Please try again." };
  }
  return { ok: true, data: json };
}

/** A subscription as the coverage-area code needs it (period end moved onto items in newer API versions). */
export function parseSubscription(o: Record<string, unknown>): StripeSubscription {
  const items = ((o.items as { data?: Record<string, unknown>[] } | undefined)?.data ?? []).map((i) => {
    const price = (i.price ?? {}) as { product?: string | { id?: string } };
    const product = typeof price.product === "string" ? price.product : (price.product?.id ?? "");
    return { id: String(i.id ?? ""), product, end: i.current_period_end as number | undefined };
  });
  return {
    id: String(o.id ?? ""),
    status: String(o.status ?? ""),
    cancel_at_period_end: o.cancel_at_period_end === true,
    current_period_end: ((o.current_period_end as number | undefined) ?? items[0]?.end) ?? null,
    items: items.map(({ id, product }) => ({ id, product })),
  };
}

export async function getSubscription(id: string): Promise<StripeResult<StripeSubscription>> {
  if (!/^sub_[A-Za-z0-9_]+$/.test(id)) return { ok: false, error: "Unknown subscription." };
  const r = await stripeCall("GET", `/subscriptions/${id}`);
  return r.ok ? { ok: true, data: parseSubscription(r.data) } : r;
}

export type AddItemParams = {
  subscriptionId: string;
  productId: string;
  priceCents: number;
  areaId: string;
  /** "always_invoice": charge the rest of this period now (a new area). "none": from the next invoice. */
  proration: "always_invoice" | "none";
};

export function addItemBody(p: AddItemParams) {
  return toForm({
    subscription: p.subscriptionId,
    quantity: 1,
    proration_behavior: p.proration,
    // A new area isn't added unless its prorated charge goes through.
    payment_behavior: p.proration === "always_invoice" ? "error_if_incomplete" : undefined,
    metadata: { area_id: p.areaId },
    price_data: {
      currency: "usd",
      product: p.productId,
      unit_amount: p.priceCents,
      tax_behavior: "exclusive",
      recurring: { interval: "month" },
    },
  });
}

export async function addSubscriptionItem(p: AddItemParams): Promise<StripeResult<{ itemId: string }>> {
  const r = await stripeCall("POST", "/subscription_items", addItemBody(p));
  return r.ok ? { ok: true, data: { itemId: String(r.data.id ?? "") } } : r;
}

/** Remove an area's item. Never a credit: the area was paid through the end of this period. */
export async function deleteSubscriptionItem(itemId: string): Promise<StripeResult<null>> {
  if (!/^si_[A-Za-z0-9_]+$/.test(itemId)) return { ok: false, error: "Unknown billing item." };
  const r = await stripeCall("DELETE", `/subscription_items/${itemId}?proration_behavior=none`);
  return r.ok ? { ok: true, data: null } : r;
}

export async function setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean): Promise<StripeResult<null>> {
  if (!/^sub_[A-Za-z0-9_]+$/.test(subscriptionId)) return { ok: false, error: "Unknown subscription." };
  const r = await stripeCall("POST", `/subscriptions/${subscriptionId}`, toForm({ cancel_at_period_end: cancel }));
  return r.ok ? { ok: true, data: null } : r;
}

/** Everything the coverage-area code calls on Stripe (swapped for a stand-in in tests). */
export const coverageStripe = {
  createCheckout: createCoverageCheckoutSession,
  getSubscription,
  addItem: addSubscriptionItem,
  deleteItem: deleteSubscriptionItem,
  setCancelAtPeriodEnd,
};
export type CoverageStripe = typeof coverageStripe;
