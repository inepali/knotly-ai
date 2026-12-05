// src/lib/actions/website-assistant.ts — start the Website Assistant add-on and open billing
// (vendor-website-widget-spec.md). Price and trial come from pricing_config on the server; one
// free trial per vendor (a vendor who already had the add-on pays from day one).
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";
import { newWidgetKey, normalizeDomain } from "@/lib/widget";
import type { SessionResult, WebsiteAssistantParams } from "@/lib/stripe";

type Pricing = { website_assistant_cents: number; website_assistant_trial_days: number };

export type AddonDeps = {
  createSession: (p: WebsiteAssistantParams) => Promise<SessionResult>;
  siteUrl: string;
};

export async function startWebsiteAssistant(sb: Sb, userId: string, deps: AddonDeps) {
  const { data: free } = await sb.rpc("website_assistant_free");
  if (free === true) return fail("The Website Assistant is free right now. No checkout needed.");
  const [{ data: pricing }, { data: subs }, { data: vendor }, { data: profile }] = await Promise.all([
    sb.rpc("vendor_pricing", { p_vendor: userId }),
    sb.from("vendor_subscriptions").select("status").eq("vendor_id", userId).eq("product", "website_assistant"),
    sb.from("vendors").select("stripe_customer_id").eq("id", userId).maybeSingle(),
    sb.from("profiles").select("email").eq("id", userId).maybeSingle(),
  ]);
  const price = (Array.isArray(pricing) ? pricing[0] : pricing) as Pricing | null;
  if (!price) return fail("The Website Assistant isn't available right now.");
  const rows = (subs ?? []) as { status: string }[];
  if (rows.some((r) => ["active", "trialing", "past_due"].includes(r.status)))
    return fail("You already have the Website Assistant.");

  const base = `${deps.siteUrl}/vendor/dashboard/agent`;
  const s = await deps.createSession({
    vendorId: userId,
    priceCents: price.website_assistant_cents,
    trialDays: rows.length > 0 ? 0 : price.website_assistant_trial_days,
    customerId: (vendor?.stripe_customer_id as string | null) ?? null,
    email: (profile?.email as string | null) ?? null,
    successUrl: `${base}?website=started`,
    cancelUrl: `${base}?website=canceled`,
  });
  return s.ok ? ok({ url: s.url }) : fail(s.error);
}

export async function openBilling(
  sb: Sb,
  userId: string,
  deps: { createPortal: (customer: string, returnUrl: string) => Promise<SessionResult>; siteUrl: string }
) {
  const { data: vendor } = await sb.from("vendors").select("stripe_customer_id").eq("id", userId).maybeSingle();
  const customer = vendor?.stripe_customer_id as string | null | undefined;
  if (!customer) return fail("There's no billing to manage yet.");
  const s = await deps.createPortal(customer, `${deps.siteUrl}/vendor/dashboard/agent`);
  return s.ok ? ok({ url: s.url }) : fail(s.error);
}

// Widget settings. vendor_widgets is written with the service-role client (no client writes),
// after the caller is known to be this vendor.

export const SaveWidgetInput = z.object({
  domains: z.array(z.string().max(300)).max(3),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Pick a color like #5037C3."),
  position: z.enum(["right", "left"]),
  greeting: z.string().max(200).optional().default(""),
});
export type SaveWidgetInput = z.input<typeof SaveWidgetInput>;

export async function saveWidget(admin: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveWidgetInput, input);
  if (!p.ok) return p;
  const domains: string[] = [];
  for (const raw of p.data.domains.filter((d) => d.trim())) {
    const d = normalizeDomain(raw);
    if (!d) return fail(`"${raw}" doesn't look like a website address.`);
    if (!domains.includes(d)) domains.push(d);
  }
  const { data: existing } = await admin.from("vendor_widgets").select("key").eq("vendor_id", userId).maybeSingle();
  const row = {
    vendor_id: userId,
    key: (existing?.key as string | undefined) ?? newWidgetKey(),
    allowed_domains: domains,
    color: p.data.color,
    position: p.data.position,
    greeting: p.data.greeting.trim() || null,
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("vendor_widgets").upsert(row, { onConflict: "vendor_id" });
  return error ? fail("We couldn't save your widget settings.") : ok({ key: row.key, domains });
}

/** New key: the old snippet stops working (use when it was copied somewhere it shouldn't be). */
export async function rotateWidgetKey(admin: Sb, userId: string) {
  const key = newWidgetKey();
  const { data, error } = await admin
    .from("vendor_widgets").update({ key, updated_at: new Date().toISOString() }).eq("vendor_id", userId).select("key");
  if (error || !data?.length) return fail("Save your widget settings first.");
  return ok({ key });
}
