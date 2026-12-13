// src/lib/actions/coverage-areas.ts — paid coverage areas (vendor-coverage-areas-spec.md).
//
// The home base is free. Each extra city or metro is one item on the vendor's coverage_areas
// Stripe subscription, at the price it was added at (price lock). Rules:
//   * Adding: the first area goes through Checkout; later ones are added to the subscription and
//     the rest of this period is charged now (the area isn't added if that charge fails).
//   * Removing (vendor) or no longer offered (admin): the area stays live until the end of the
//     period, then drops off. No prorated credit, ever.
//   * Founder Members: discount applied when an area is added; areas a vendor already had move to
//     the discounted price from the next invoice.
// vendor_coverage_areas is written with the service-role client only, after an ownership check.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";
import type { CoverageStripe } from "@/lib/stripe";

export type CoverageArea = {
  id: string;
  kind: "city" | "metro";
  metro_slug: string | null;
  label: string;
  radius_miles: number | null;
  status: "pending" | "active" | "ending" | "ended";
  list_price_cents: number;
  discount_pct: number;
  price_cents: number;
  stripe_item_id: string | null;
  granted_by: string | null;
  ends_at: string | null;
  created_at: string;
};

export type CoverageSettings = { maxAreas: number; cityMaxRadius: number; founderDiscountPct: number };

export type CoverageDeps = {
  stripe: CoverageStripe;
  siteUrl: string;
  /** Server-side Places lookup of the picked city; coordinates never come from the browser. */
  lookupPlace?: (
    placeId: string,
    kind: "city",
    sessionToken?: string | null
  ) => Promise<{ placeId: string; label: string; lat: number; lng: number } | null>;
};

const AREA_COLS =
  "id, kind, metro_slug, label, radius_miles, status, list_price_cents, discount_pct, price_cents, stripe_item_id, granted_by, ends_at, created_at";
const LIVE_SUB = ["active", "trialing", "past_due"];

/** "Ending" areas whose time is up become "ended" (display + frees the unique slot). */
async function closeEnded(admin: Sb, vendorId?: string) {
  let q = admin
    .from("vendor_coverage_areas")
    .update({ status: "ended", stripe_item_id: null, updated_at: new Date().toISOString() })
    .eq("status", "ending")
    .lte("ends_at", new Date().toISOString());
  if (vendorId) q = q.eq("vendor_id", vendorId);
  const { error } = await q;
  if (error) console.error("[coverage] close ended", error.message);
}

export async function loadCoverageSettings(db: Sb): Promise<CoverageSettings> {
  const { data } = await db
    .from("pricing_config")
    .select("coverage_max_areas, coverage_city_max_radius, coverage_founder_discount_pct")
    .is("metro_slug", null)
    .maybeSingle();
  const d = data as { coverage_max_areas?: number; coverage_city_max_radius?: number; coverage_founder_discount_pct?: number } | null;
  return {
    maxAreas: d?.coverage_max_areas ?? 5,
    cityMaxRadius: d?.coverage_city_max_radius ?? 50,
    founderDiscountPct: d?.coverage_founder_discount_pct ?? 50,
  };
}

type Price = { list_price_cents: number; discount_pct: number; price_cents: number };
async function priceFor(db: Sb, vendorId: string, kind: "city" | "metro", metro: string | null): Promise<Price | null> {
  const { data, error } = await db.rpc("coverage_price", { p_vendor: vendorId, p_kind: kind, p_metro: metro });
  const row = (Array.isArray(data) ? data[0] : data) as Price | undefined;
  return error || !row ? null : row;
}

type SubRow = { stripe_subscription_id: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean };
async function liveSubscription(db: Sb, vendorId: string): Promise<SubRow | null> {
  const { data } = await db
    .from("vendor_subscriptions")
    .select("stripe_subscription_id, status, current_period_end, cancel_at_period_end")
    .eq("vendor_id", vendorId)
    .eq("product", "coverage_areas")
    .in("status", LIVE_SUB)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as SubRow | null) ?? null;
}

// ---- Vendor view ---------------------------------------------------------------------------------

export type CoverageMetroChoice = { slug: string; label: string; covers: string[]; price: Price };

/** The vendor's areas, billing state, what they can still add, and at what price. */
export async function loadCoverageAreas(sb: Sb, admin: Sb, vendorId: string) {
  await closeEnded(admin, vendorId);
  const [{ data: rows }, sub, settings, { data: metros }, { data: vendor }] = await Promise.all([
    sb.from("vendor_coverage_areas").select(AREA_COLS).eq("vendor_id", vendorId).neq("status", "ended").order("created_at"),
    liveSubscription(sb, vendorId),
    loadCoverageSettings(sb),
    sb.from("metros").select("slug, label, name, state, covers").eq("active", true).eq("coverage_enabled", true).order("sort_order").order("label"),
    sb.from("vendors").select("founder_at, stripe_customer_id").eq("id", vendorId).maybeSingle(),
  ]);
  const areas = ((rows ?? []) as CoverageArea[]).filter((a) => a.status !== "pending" || a.granted_by);
  const taken = new Set(areas.filter((a) => a.kind === "metro").map((a) => a.metro_slug));
  const metroRows = ((metros ?? []) as { slug: string; label: string | null; name: string; state: string; covers: string[] | null }[]).filter(
    (m) => !taken.has(m.slug)
  );
  const prices = await Promise.all(metroRows.map((m) => priceFor(sb, vendorId, "metro", m.slug)));
  const choices: CoverageMetroChoice[] = metroRows
    .map((m, i) => ({ slug: m.slug, label: m.label?.trim() || `${m.name}, ${m.state}`, covers: m.covers ?? [], price: prices[i]! }))
    .filter((m) => !!m.price);
  const cityDefault = await priceFor(sb, vendorId, "city", null);
  return {
    areas,
    settings,
    metroChoices: choices,
    cityDefaultPrice: cityDefault,
    isFounder: !!(vendor as { founder_at?: string | null } | null)?.founder_at,
    hasBilling: !!(vendor as { stripe_customer_id?: string | null } | null)?.stripe_customer_id,
    subscription: sub && {
      status: sub.status,
      periodEnd: sub.current_period_end,
      paused: sub.status === "past_due" && !!sub.current_period_end && Date.parse(sub.current_period_end) < Date.now() - 86_400_000,
    },
    monthlyCents: areas.filter((a) => !a.granted_by && a.status === "active").reduce((n, a) => n + a.price_cents, 0),
  };
}

// ---- Add ------------------------------------------------------------------------------------------

const PlaceId = z.string().regex(/^[A-Za-z0-9_-]{10,300}$/, "Pick the city from the list again.");
// expectedPriceCents: the monthly price the vendor saw. If the server's price differs (a city
// inside a metro with its own price, or an admin change meanwhile), nothing is added and the vendor
// is shown the real price to confirm.
const Expected = z.number().int().min(0).max(100_000).optional();
export const AddCoverageAreaInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("metro"), metroSlug: z.string().regex(/^[a-z0-9-]{1,80}$/), expectedPriceCents: Expected }),
  z.object({
    kind: z.literal("city"),
    expectedPriceCents: Expected,
    placeId: PlaceId,
    placesSession: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).nullable().optional(),
    radiusMiles: z.number().int().min(10, "A city area is at least 10 miles.").max(150),
  }),
]);
export type AddCoverageAreaInput = z.input<typeof AddCoverageAreaInput>;

export type AddResult = { areaId: string; url: string | null; label: string };

/**
 * Add a city or metro. Returns a Checkout URL for the first area (the webhook turns it on), or
 * null when it was added to the existing subscription and is already active.
 */
export async function addCoverageArea(sb: Sb, admin: Sb, vendorId: string, input: unknown, deps: CoverageDeps) {
  const p = parseInput(AddCoverageAreaInput, input);
  if (!p.ok) return p;
  const i = p.data;
  const { data: vendor } = await sb.from("vendors").select("id, stripe_customer_id").eq("id", vendorId).maybeSingle();
  if (!vendor) return fail("Create the business profile first.");

  await closeEnded(admin, vendorId);
  // Checkouts the vendor walked away from leave a pending row behind; clear them first.
  await admin
    .from("vendor_coverage_areas")
    .delete()
    .eq("vendor_id", vendorId)
    .eq("status", "pending")
    .is("stripe_item_id", null)
    .is("granted_by", null);

  const settings = await loadCoverageSettings(admin);
  const { count } = await admin
    .from("vendor_coverage_areas")
    .select("id", { count: "exact", head: true })
    .eq("vendor_id", vendorId)
    .neq("status", "ended");
  if ((count ?? 0) >= settings.maxAreas) return fail(`You can have up to ${settings.maxAreas} coverage areas.`);

  let row: Record<string, unknown>;
  if (i.kind === "metro") {
    const { data: m } = await admin
      .from("metros")
      .select("slug, label, name, state, active, coverage_enabled")
      .eq("slug", i.metroSlug)
      .maybeSingle();
    const metro = m as { slug: string; label: string | null; name: string; state: string; active: boolean; coverage_enabled: boolean } | null;
    if (!metro || !metro.active || !metro.coverage_enabled) return fail("That metro isn't offered as a coverage area right now.");
    const { data: dupe } = await admin
      .from("vendor_coverage_areas")
      .select("id")
      .eq("vendor_id", vendorId)
      .eq("kind", "metro")
      .eq("metro_slug", metro.slug)
      .neq("status", "ended")
      .maybeSingle();
    if (dupe) return fail("You already cover that metro.");
    row = { kind: "metro", metro_slug: metro.slug, label: `${metro.label?.trim() || `${metro.name}, ${metro.state}`} metro` };
  } else {
    if (i.radiusMiles > settings.cityMaxRadius) return fail(`A city area can reach up to ${settings.cityMaxRadius} miles.`);
    if (!deps.lookupPlace) return fail("City search isn't available right now. Try again later.");
    const c = await deps.lookupPlace(i.placeId, "city", i.placesSession);
    if (!c) return fail("We couldn't find that city. Pick it from the list again.");
    const { data: dupe } = await admin
      .from("vendor_coverage_areas")
      .select("id")
      .eq("vendor_id", vendorId)
      .eq("kind", "city")
      .eq("place_id", c.placeId)
      .neq("status", "ended")
      .maybeSingle();
    if (dupe) return fail("You already cover that city.");
    const point = `SRID=4326;POINT(${c.lng} ${c.lat})`;
    const { data: metroSlug } = await admin.rpc("coverage_metro_for_point", { p_point: point });
    row = {
      kind: "city",
      metro_slug: typeof metroSlug === "string" ? metroSlug : null,
      place_id: c.placeId,
      label: c.label.slice(0, 120),
      center: point,
      radius_miles: i.radiusMiles,
    };
  }

  const price = await priceFor(admin, vendorId, row.kind as "city" | "metro", (row.metro_slug as string | null) ?? null);
  if (!price) return fail("Coverage areas aren't available right now.");
  if (i.expectedPriceCents !== undefined && i.expectedPriceCents !== price.price_cents)
    return { ok: false as const, error: "PRICE_CHANGED", priceCents: price.price_cents, label: row.label as string };
  const { data: inserted, error: insertError } = await admin
    .from("vendor_coverage_areas")
    .insert({ vendor_id: vendorId, status: "pending", ...row, ...price })
    .select("id")
    .single();
  if (insertError || !inserted) {
    console.error("[coverage] insert", insertError?.message);
    return fail(/duplicate|unique/i.test(insertError?.message ?? "") ? "You already cover that area." : "We couldn't add that area.");
  }
  const areaId = inserted.id as string;
  const label = row.label as string;
  const dropPending = () => admin.from("vendor_coverage_areas").delete().eq("id", areaId).eq("status", "pending");

  const sub = await liveSubscription(admin, vendorId);
  if (!sub) {
    const { data: profile } = await sb.from("profiles").select("email").eq("id", vendorId).maybeSingle();
    const base = `${deps.siteUrl}/vendor/dashboard/business`;
    const s = await deps.stripe.createCheckout({
      vendorId,
      areaId,
      label,
      priceCents: price.price_cents,
      customerId: (vendor.stripe_customer_id as string | null) ?? null,
      email: (profile?.email as string | null) ?? null,
      successUrl: `${base}?coverage=added#coverage-areas`,
      cancelUrl: `${base}?coverage=canceled#coverage-areas`,
    });
    if (!s.ok) {
      await dropPending();
      return fail(s.error);
    }
    return ok<AddResult>({ areaId, url: s.url, label });
  }

  if (sub.status === "past_due") {
    await dropPending();
    return fail("Your last coverage payment didn't go through. Update your card in Manage billing first.");
  }
  const live = await deps.stripe.getSubscription(sub.stripe_subscription_id);
  if (!live.ok || !live.data.items[0]?.product) {
    await dropPending();
    return fail(live.ok ? "We couldn't add that area. Please try again." : live.error);
  }
  const added = await deps.stripe.addItem({
    subscriptionId: live.data.id,
    productId: live.data.items[0].product,
    priceCents: price.price_cents,
    areaId,
    proration: "always_invoice",
  });
  if (!added.ok) {
    await dropPending();
    return fail(added.error);
  }
  const now = new Date().toISOString();
  await admin.from("vendor_coverage_areas").update({ status: "active", stripe_item_id: added.data.itemId, updated_at: now }).eq("id", areaId);

  // The subscription was set to end because the vendor had removed their last area. It continues
  // now, so areas still riding on it until period end drop their item (no credit, as with removal).
  if (live.data.cancel_at_period_end) {
    const resumed = await deps.stripe.setCancelAtPeriodEnd(live.data.id, false);
    if (!resumed.ok) console.error("[coverage] resume subscription", live.data.id, resumed.error);
    const { data: riding } = await admin
      .from("vendor_coverage_areas")
      .select("id, stripe_item_id")
      .eq("vendor_id", vendorId)
      .eq("status", "ending")
      .not("stripe_item_id", "is", null);
    for (const r of (riding ?? []) as { id: string; stripe_item_id: string }[]) {
      const d = await deps.stripe.deleteItem(r.stripe_item_id);
      if (d.ok) await admin.from("vendor_coverage_areas").update({ stripe_item_id: null, updated_at: now }).eq("id", r.id);
      else console.error("[coverage] drop ending item", r.id, d.error);
    }
  }
  return ok<AddResult>({ areaId, url: null, label });
}

// ---- Remove / keep -------------------------------------------------------------------------------

export const AreaIdInput = z.object({ areaId: z.uuid() });

type EndOutcome = { endsAt: string | null };

/**
 * End one billed area at the end of the current period (no credit). The last item on a
 * subscription can't be deleted, so then the subscription is set to cancel at period end instead.
 */
async function endBilledArea(admin: Sb, area: CoverageArea & { vendor_id: string }, deps: CoverageDeps): Promise<EndOutcome | string> {
  const now = new Date().toISOString();
  if (area.granted_by) {
    await admin.from("vendor_coverage_areas").update({ status: "ended", ends_at: now, updated_at: now }).eq("id", area.id);
    return { endsAt: null };
  }
  const sub = await liveSubscription(admin, area.vendor_id);
  if (!sub || !area.stripe_item_id) {
    await admin.from("vendor_coverage_areas").update({ status: "ended", ends_at: now, stripe_item_id: null, updated_at: now }).eq("id", area.id);
    return { endsAt: null };
  }
  const live = await deps.stripe.getSubscription(sub.stripe_subscription_id);
  if (!live.ok) return live.error;
  const endsAt = live.data.current_period_end ? new Date(live.data.current_period_end * 1000).toISOString() : sub.current_period_end;
  const others = live.data.items.filter((it) => it.id !== area.stripe_item_id);
  let itemAfter: string | null = null;
  if (others.length === 0) {
    const r = await deps.stripe.setCancelAtPeriodEnd(live.data.id, true);
    if (!r.ok) return r.error;
    itemAfter = area.stripe_item_id; // still on the subscription until it ends
  } else {
    const r = await deps.stripe.deleteItem(area.stripe_item_id);
    if (!r.ok) return r.error;
  }
  await admin
    .from("vendor_coverage_areas")
    .update({ status: "ending", ends_at: endsAt, stripe_item_id: itemAfter, updated_at: now })
    .eq("id", area.id);
  return { endsAt };
}

async function ownArea(admin: Sb, vendorId: string, areaId: string) {
  const { data } = await admin.from("vendor_coverage_areas").select(`${AREA_COLS}, vendor_id`).eq("id", areaId).eq("vendor_id", vendorId).maybeSingle();
  return (data as (CoverageArea & { vendor_id: string }) | null) ?? null;
}

/** Vendor removes an area: live until the end of this billing period, then not billed again. */
export async function removeCoverageArea(admin: Sb, vendorId: string, input: unknown, deps: CoverageDeps) {
  const p = parseInput(AreaIdInput, input);
  if (!p.ok) return p;
  const area = await ownArea(admin, vendorId, p.data.areaId);
  if (!area || area.status === "ended") return fail("That area isn't on your account.");
  if (area.status === "ending") return ok({ endsAt: area.ends_at });
  if (area.status === "pending") {
    await admin.from("vendor_coverage_areas").delete().eq("id", area.id).eq("status", "pending");
    return ok({ endsAt: null });
  }
  const r = await endBilledArea(admin, area, deps);
  return typeof r === "string" ? fail(r) : ok(r);
}

/** "Keep it": undo a removal before the period ends. Billed again from the next invoice, same price. */
export async function keepCoverageArea(admin: Sb, vendorId: string, input: unknown, deps: CoverageDeps) {
  const p = parseInput(AreaIdInput, input);
  if (!p.ok) return p;
  const area = await ownArea(admin, vendorId, p.data.areaId);
  if (!area || area.status !== "ending" || !area.ends_at || Date.parse(area.ends_at) <= Date.now())
    return fail("That area has already ended. Add it again instead.");
  if (area.kind === "metro" && area.metro_slug) {
    const { data: m } = await admin.from("metros").select("active, coverage_enabled").eq("slug", area.metro_slug).maybeSingle();
    if (!m?.active || !m?.coverage_enabled) return fail("Knotly no longer offers that metro as a coverage area.");
  }
  const sub = await liveSubscription(admin, vendorId);
  if (!sub) return fail("Your coverage subscription has ended. Add the area again instead.");
  const now = new Date().toISOString();
  if (area.stripe_item_id) {
    // Its item never left: the subscription was set to end. Undo that.
    const r = await deps.stripe.setCancelAtPeriodEnd(sub.stripe_subscription_id, false);
    if (!r.ok) return fail(r.error);
    await admin.from("vendor_coverage_areas").update({ status: "active", ends_at: null, updated_at: now }).eq("id", area.id);
    return ok({ kept: true });
  }
  const live = await deps.stripe.getSubscription(sub.stripe_subscription_id);
  if (!live.ok || !live.data.items[0]?.product) return fail(live.ok ? "We couldn't keep that area. Please try again." : live.error);
  const added = await deps.stripe.addItem({
    subscriptionId: live.data.id,
    productId: live.data.items[0].product,
    priceCents: area.price_cents, // locked price
    areaId: area.id,
    proration: "none", // this period is already paid
  });
  if (!added.ok) return fail(added.error);
  await admin.from("vendor_coverage_areas").update({ status: "active", ends_at: null, stripe_item_id: added.data.itemId, updated_at: now }).eq("id", area.id);
  return ok({ kept: true });
}

// ---- Admin ----------------------------------------------------------------------------------------

export type EndedForMetro = { vendorId: string; label: string; endsAt: string | null }[];

/**
 * A metro was deactivated or is no longer offered: every vendor area for it ends at the end of
 * that vendor's billing period (granted areas end now). No credits. Returns who to email.
 */
export async function endCoverageForMetro(admin: Sb, metroSlug: string, deps: CoverageDeps): Promise<EndedForMetro> {
  const { data } = await admin
    .from("vendor_coverage_areas")
    .select(`${AREA_COLS}, vendor_id`)
    .eq("kind", "metro")
    .eq("metro_slug", metroSlug)
    .in("status", ["pending", "active"]);
  const out: EndedForMetro = [];
  for (const a of (data ?? []) as (CoverageArea & { vendor_id: string })[]) {
    if (a.status === "pending") {
      await admin.from("vendor_coverage_areas").delete().eq("id", a.id).eq("status", "pending");
      continue;
    }
    const r = await endBilledArea(admin, a, deps);
    if (typeof r === "string") console.error("[coverage] end for metro", a.id, r);
    else out.push({ vendorId: a.vendor_id, label: a.label, endsAt: r.endsAt });
  }
  return out;
}

/** How many vendors have a live area for each metro (Admin → Metros "Paid vendors"). */
export async function paidVendorsByMetro(admin: Sb): Promise<Record<string, number>> {
  const { data } = await admin
    .from("vendor_coverage_areas")
    .select("metro_slug, vendor_id")
    .eq("kind", "metro")
    .in("status", ["active", "ending"]);
  const seen: Record<string, Set<string>> = {};
  for (const r of (data ?? []) as { metro_slug: string; vendor_id: string }[]) (seen[r.metro_slug] ??= new Set()).add(r.vendor_id);
  return Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v.size]));
}

export const GrantMetroAreaInput = z.object({
  vendorId: z.uuid(),
  metroSlug: z.string().regex(/^[a-z0-9-]{1,80}$/),
  note: z.string().trim().min(3, "Give a reason.").max(300),
});

/** Owner grants a free metro area (support cases, perks). Never billed; logged. */
export async function grantMetroArea(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(GrantMetroAreaInput, input);
  if (!p.ok) return p;
  const { vendorId, metroSlug, note } = p.data;
  await closeEnded(admin, vendorId);
  const { data: m } = await admin.from("metros").select("slug, label, name, state, active").eq("slug", metroSlug).maybeSingle();
  const metro = m as { slug: string; label: string | null; name: string; state: string; active: boolean } | null;
  if (!metro || !metro.active) return fail("That metro isn't active.");
  const price = await priceFor(admin, vendorId, "metro", metroSlug);
  const label = `${metro.label?.trim() || `${metro.name}, ${metro.state}`} metro`;
  const { error } = await admin.from("vendor_coverage_areas").insert({
    vendor_id: vendorId,
    kind: "metro",
    metro_slug: metroSlug,
    label,
    status: "active",
    list_price_cents: price?.list_price_cents ?? 0,
    discount_pct: 100,
    price_cents: 0,
    granted_by: adminId,
    grant_note: note,
  });
  if (error) return fail(/duplicate|unique/i.test(error.message) ? "This vendor already covers that metro." : error.message);
  const { error: logError } = await admin.rpc("admin_log", {
    p_admin: adminId,
    p_action: "grant_coverage_area",
    p_target_type: "vendor",
    p_target_id: vendorId,
    p_reason: note,
    p_before: null,
    p_after: { metro_slug: metroSlug, label },
    p_approved_by: null,
  });
  if (logError) console.error("[coverage] admin_log", logError.message);
  return ok({ label });
}

/**
 * A vendor just became a Founder Member: their billed areas move to the discounted price from the
 * next invoice (swap the item, no proration, so this period isn't re-billed or credited).
 */
export async function applyFounderCoverageDiscount(admin: Sb, vendorId: string, deps: Pick<CoverageDeps, "stripe">) {
  const { data } = await admin
    .from("vendor_coverage_areas")
    .select(`${AREA_COLS}, vendor_id`)
    .eq("vendor_id", vendorId)
    .eq("status", "active")
    .is("granted_by", null)
    .eq("discount_pct", 0)
    .not("stripe_item_id", "is", null);
  const areas = (data ?? []) as (CoverageArea & { vendor_id: string })[];
  if (!areas.length) return 0;
  const sub = await liveSubscription(admin, vendorId);
  if (!sub) return 0;
  const live = await deps.stripe.getSubscription(sub.stripe_subscription_id);
  if (!live.ok || !live.data.items[0]?.product) return 0;
  let moved = 0;
  for (const a of areas) {
    // Discount on the price the area was locked at, not today's list price.
    const { discount_pct: pct } = (await priceFor(admin, vendorId, a.kind, a.metro_slug)) ?? { discount_pct: 0 };
    if (!pct) continue;
    const price = Math.round((a.list_price_cents * (100 - pct)) / 100);
    const added = await deps.stripe.addItem({
      subscriptionId: live.data.id,
      productId: live.data.items[0].product,
      priceCents: price,
      areaId: a.id,
      proration: "none",
    });
    if (!added.ok) {
      console.error("[coverage] founder price", a.id, added.error);
      continue;
    }
    const removed = await deps.stripe.deleteItem(a.stripe_item_id!);
    if (!removed.ok) console.error("[coverage] founder old item", a.id, removed.error);
    await admin
      .from("vendor_coverage_areas")
      .update({ discount_pct: pct, price_cents: price, stripe_item_id: added.data.itemId, updated_at: new Date().toISOString() })
      .eq("id", a.id);
    moved++;
  }
  return moved;
}
