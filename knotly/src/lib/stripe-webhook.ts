// src/lib/stripe-webhook.ts — what Knotly does with each (already verified) Stripe event.
// Kept apart from the route so it can be tested with a stand-in database client.
import type { SupabaseClient } from "@supabase/supabase-js";

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };
export type WebhookOutcome = "duplicate" | "granted" | "revoked" | "credited" | "debited" | "ignored" | "error";

export async function handleStripeEvent(db: SupabaseClient, event: StripeEvent): Promise<WebhookOutcome> {
  // De-dupe: Stripe may deliver the same event more than once.
  const { error: seen } = await db.from("stripe_events").insert({ id: event.id, type: event.type });
  if (seen) return seen.code === "23505" || /duplicate/i.test(seen.message) ? "duplicate" : "error";

  const o = event.data.object;
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    if (o.payment_status !== "paid") return "ignored"; // async methods finish in a later event
    const meta = (o.metadata ?? {}) as Record<string, string>;
    // Vendor wallet reload: credit the pre-tax amount (amount_subtotal), once per session.
    if (meta.type === "wallet_reload") {
      if (!meta.vendor_id) return "ignored";
      const { error } = await db.rpc("credit_wallet", {
        p_vendor: meta.vendor_id,
        p_cents: (o.amount_subtotal as number | undefined) ?? 0,
        p_session: o.id as string,
        p_intent: (o.payment_intent as string | null) ?? null,
      });
      if (error) console.error("[stripe] wallet credit failed", o.id, error.message);
      if (error) return "error";
      // Leads from the vendor's page that waited for funds are paid for and unlocked now.
      const { error: unlockError } = await db.rpc("unlock_page_leads", { p_vendor: meta.vendor_id });
      if (unlockError) console.error("[stripe] unlock page leads", meta.vendor_id, unlockError.message);
      // Inquiries the Vendor Agent held for credits continue now (workflow runs only).
      try {
        const { resumeWaitingThreads } = await import("./agent-trigger");
        await resumeWaitingThreads(meta.vendor_id);
      } catch (e) {
        console.error("[stripe] resume waiting threads", meta.vendor_id, e instanceof Error ? e.message : e);
      }
      return "credited";
    }
    const keys = (meta.keys ?? "").split(",").filter(Boolean);
    const project = meta.project_id || (o.client_reference_id as string | undefined);
    if (!project || !keys.length) return "ignored";
    const tax = (o.total_details as { amount_tax?: number } | undefined)?.amount_tax ?? 0;
    const { error } = await db.rpc("grant_addons", {
      p_project: project,
      p_keys: keys,
      p_session: o.id as string,
      p_intent: (o.payment_intent as string | null) ?? null,
      p_amount: (o.amount_total as number | undefined) ?? 0,
      p_tax: tax,
    });
    return error ? "error" : "granted";
  }

  // Website Assistant subscription: keep vendor_subscriptions in step with Stripe.
  if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    const meta = (o.metadata ?? {}) as Record<string, string>;
    const product = meta.type === "coverage_areas" ? "coverage_areas" : meta.type === "website_assistant" ? "website_assistant" : null;
    if (!product || !meta.vendor_id || typeof o.id !== "string") return "ignored";
    const deleted = event.type === "customer.subscription.deleted";
    const row = subscriptionRow(o, meta.vendor_id, deleted, product);
    const { error } = await db.from("vendor_subscriptions").upsert(row, { onConflict: "stripe_subscription_id" });
    if (error) return "error";
    // The vendor's Stripe customer, reused for later checkouts and the billing portal.
    await db.from("vendors").update({ stripe_customer_id: row.stripe_customer_id }).eq("id", meta.vendor_id).is("stripe_customer_id", null);
    if (product === "coverage_areas") {
      const err = await syncCoverageAreas(db, o, meta, deleted);
      if (err) return "error";
    }
    return row.status === "canceled" ? "revoked" : "granted";
  }

  if (event.type === "charge.refunded") {
    const intent = o.payment_intent as string | undefined;
    if (!intent) return "ignored";
    // A wallet reload? Take back the refunded share (partial refunds too). null = not a reload.
    const { data: debited, error: walletError } = await db.rpc("refund_wallet_payment", {
      p_intent: intent,
      p_amount: (o.amount as number | undefined) ?? 0,
      p_refunded: (o.amount_refunded as number | undefined) ?? 0,
    });
    if (walletError) return "error";
    if (typeof debited === "number") return "debited";
    // Partial refunds keep access; only a full refund takes the add-ons back.
    if (o.amount_refunded !== o.amount) return "ignored";
    const { error } = await db.rpc("revoke_addons_for_payment", { p_intent: intent });
    return error ? "error" : "revoked";
  }

  return "ignored";
}

const isoFromUnix = (v: unknown) => (typeof v === "number" ? new Date(v * 1000).toISOString() : null);

/** A Stripe subscription object → our row. current_period_end moved onto items in newer API versions. */
export function subscriptionRow(
  o: Record<string, unknown>,
  vendorId: string,
  deleted: boolean,
  product: "website_assistant" | "coverage_areas" = "website_assistant"
) {
  const items = (o.items as { data?: { current_period_end?: number }[] } | undefined)?.data ?? [];
  const periodEnd = (o.current_period_end as number | undefined) ?? items[0]?.current_period_end;
  const customer = typeof o.customer === "string" ? o.customer : ((o.customer as { id?: string } | null)?.id ?? "");
  return {
    vendor_id: vendorId,
    product,
    stripe_subscription_id: o.id as string,
    stripe_customer_id: customer,
    status: deleted ? "canceled" : String(o.status ?? "incomplete"),
    current_period_end: isoFromUnix(periodEnd),
    trial_end: isoFromUnix(o.trial_end),
    cancel_at_period_end: o.cancel_at_period_end === true,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Coverage areas (vendor-coverage-areas-spec.md §8). The first area is bought through Checkout,
 * so its subscription item is only known here: tie it to the area named in metadata.area_id and
 * turn the area on once Stripe says the subscription is paid. When the subscription ends, every
 * billed area ends with it (granted areas are not billed and stay). Returns an error message or null.
 */
export async function syncCoverageAreas(
  db: SupabaseClient,
  o: Record<string, unknown>,
  meta: Record<string, string>,
  deleted: boolean
): Promise<string | null> {
  const now = new Date().toISOString();
  if (deleted) {
    const { error } = await db
      .from("vendor_coverage_areas")
      .update({ status: "ended", ends_at: now, stripe_item_id: null, updated_at: now })
      .eq("vendor_id", meta.vendor_id)
      .is("granted_by", null)
      .neq("status", "ended");
    if (error) console.error("[stripe] coverage areas end", meta.vendor_id, error.message);
    return error?.message ?? null;
  }
  const status = String(o.status ?? "");
  const firstItem = (o.items as { data?: { id?: string }[] } | undefined)?.data?.[0]?.id;
  if (!meta.area_id || !firstItem || !["active", "trialing"].includes(status)) return null;
  const { error } = await db
    .from("vendor_coverage_areas")
    .update({ status: "active", stripe_item_id: firstItem, updated_at: now })
    .eq("id", meta.area_id)
    .eq("vendor_id", meta.vendor_id)
    .eq("status", "pending")
    .is("stripe_item_id", null);
  if (error) console.error("[stripe] coverage area activate", meta.area_id, error.message);
  return error?.message ?? null;
}
