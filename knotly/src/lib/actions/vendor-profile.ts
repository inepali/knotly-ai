// src/lib/actions/vendor-profile.ts — the business profile, packages, add-ons, testimonials
// and publishing (shared by the dashboard forms).
import { z } from "zod";
import { after } from "next/server";
import { Category, resolveMetro } from "@/agent/shared";
import { refreshVendorEmbedding } from "@/lib/embeddings";
import { grantSignupCredit } from "@/lib/signup-credit";
import { toE164 } from "@/lib/public-chat";
import { fail, ok, parseInput, type ActionCtx, type Sb } from "./result";

// Business phone / email (Business page). "" clears; undefined leaves it as is. Kept in
// vendor_business_contacts, which only the vendor can read; couples see them after opening an estimate.
const BusinessPhone = z
  .string()
  .trim()
  .max(25, "That phone number is too long.")
  .transform((p, ctx) => {
    if (!p) return null;
    const e164 = toE164(p);
    if (!e164) {
      ctx.addIssue({ code: "custom", message: "Please enter a valid business phone, like (704) 555-0100." });
      return z.NEVER;
    }
    return e164;
  });
const BusinessEmail = z
  .string()
  .trim()
  .max(254, "That email is too long.")
  .transform((e, ctx) => {
    if (!e) return null;
    if (!z.email().safeParse(e).success) {
      ctx.addIssue({ code: "custom", message: "Please enter a valid business email." });
      return z.NEVER;
    }
    return e.toLowerCase();
  });

export const SaveBusinessProfileInput = z.object({
  businessName: z.string().optional(),
  category: Category.optional(),
  bio: z.string().max(1500).optional().describe("2-4 sentences in the vendor's voice"),
  metro: z.string().optional(),
  website: z.string().url().optional(),
  businessPhone: BusinessPhone.optional(),
  businessEmail: BusinessEmail.optional(),
});
export type SaveBusinessProfileInput = z.input<typeof SaveBusinessProfileInput>;

export const SavePackagesInput = z.object({
  packages: z
    .array(
      z.object({
        name: z.string().max(80),
        description: z.string().max(800).optional(),
        price: z.number().int().positive(),
        inclusions: z.array(z.string().max(120)).max(20).default([]),
      })
    )
    .min(1)
    .max(10),
});
export type SavePackagesInput = z.input<typeof SavePackagesInput>;

export const SaveAddOnsInput = z.object({
  addOns: z
    .array(
      z.object({
        name: z.string().max(80),
        description: z.string().max(400).optional(),
        price: z.number().int().min(0),
      })
    )
    .min(1)
    .max(20),
});
export type SaveAddOnsInput = z.input<typeof SaveAddOnsInput>;

// Service area (vendor-service-area-spec.md): home city, primary coverage, extra reach, and the
// fixed fees added to estimates past primary coverage. Fees are whole dollars here, cents in the db.
const Dollars = z.number().int().min(0).max(100_000).nullable();
export const SaveServiceAreaInput = z
  .object({
    homeCity: z.string().trim().max(200).optional(),
    homePlaceId: z.string().regex(/^[A-Za-z0-9_-]{10,300}$/, "Pick your city from the list again.").nullable().optional(),
    placesSession: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).nullable().optional(),
    primaryMiles: z.number().int().min(1, "Primary coverage is at least 1 mile.").max(500, "Primary coverage is at most 500 miles."),
    extraReachMiles: z.number().int().min(0).max(300, "Extra reach is at most 300 miles."),
    travelFee: Dollars,
    accommodationFee: Dollars,
    accommodationAfterMiles: z.number().int().min(1).max(1000).nullable(),
  })
  .refine((i) => i.accommodationAfterMiles == null || i.accommodationAfterMiles <= i.primaryMiles + i.extraReachMiles, {
    message: "The accommodation distance should be within your total reach.",
    path: ["accommodationAfterMiles"],
  });
export type SaveServiceAreaInput = z.input<typeof SaveServiceAreaInput>;

export type LookupCity = (
  placeId: string,
  kind: "city",
  sessionToken?: string | null
) => Promise<{ placeId: string; label: string; lat: number; lng: number } | null>;

export async function saveServiceArea(sb: Sb, userId: string, input: unknown, deps: { lookupPlace?: LookupCity } = {}) {
  const p = parseInput(SaveServiceAreaInput, input);
  if (!p.ok) return p;
  const i = p.data;
  const { data: current } = await sb.from("vendors").select("id, home_place_id").eq("id", userId).maybeSingle();
  if (!current) return fail("Create the business profile first.");

  const patch: Record<string, unknown> = {
    service_radius_miles: i.primaryMiles,
    extra_reach_miles: i.extraReachMiles,
    travel_fee_cents: i.travelFee == null ? null : i.travelFee * 100,
    accommodation_fee_cents: i.accommodationFee == null ? null : i.accommodationFee * 100,
    accommodation_after_miles: i.accommodationAfterMiles,
  };
  if (i.homePlaceId && i.homePlaceId !== current.home_place_id) {
    if (!deps.lookupPlace) return fail("City search isn't available right now. Try again later.");
    const c = await deps.lookupPlace(i.homePlaceId, "city", i.placesSession);
    if (!c) return fail("We couldn't find that city. Pick it from the list again.");
    Object.assign(patch, {
      home_place_id: c.placeId,
      home_city_label: c.label,
      location: `SRID=4326;POINT(${c.lng} ${c.lat})`,
    });
  }
  const { error } = await sb.from("vendors").update(patch).eq("id", userId);
  if (error) return fail(error.message);
  return ok({ primaryMiles: i.primaryMiles, reachMiles: i.primaryMiles + i.extraReachMiles });
}

export const PublishProfileInput = z.object({ publish: z.boolean() });
export type PublishProfileInput = z.input<typeof PublishProfileInput>;

/** The vendor's own row with packages, or null. */
export async function getVendor(sb: Sb, userId: string) {
  const { data } = await sb
    .from("vendors")
    .select(
      "id, business_name, category, bio, metro_slug, price_min, published, vendor_packages(id, name, price), testimonials(id)"
    )
    .eq("id", userId)
    .maybeSingle();
  return data;
}

// Re-embed after the response finishes, so saves stay fast
const reembed = (userId: string) => after(() => refreshVendorEmbedding(userId));

async function syncPrices(sb: Sb, userId: string) {
  const { data } = await sb.from("vendor_packages").select("price").eq("vendor_id", userId);
  if (!data?.length) return;
  const p = data.map((x) => x.price);
  await sb
    .from("vendors")
    .update({ price_min: Math.min(...p), price_max: Math.max(...p) })
    .eq("id", userId);
}

export async function getMyBusiness(sb: Sb, userId: string) {
  return ok((await getVendor(sb, userId)) ?? { empty: true });
}

/**
 * `deps.admin` (service role) lets the first save grant the $10 signup credit: it needs the
 * business row, which this save creates. `signupCreditCents` is > 0 only on the save that granted it.
 */
export async function saveBusinessProfile(sb: Sb, userId: string, input: unknown, deps: { admin?: Sb } = {}) {
  const p = parseInput(SaveBusinessProfileInput, input);
  if (!p.ok) return p;
  const i = p.data;

  const existing = await getVendor(sb, userId);
  if (!existing && (!i.businessName || !i.category)) {
    return fail("Need the business name and category first.");
  }
  let place = {};
  if (i.metro) {
    const m = await resolveMetro(sb, i.metro);
    if (!m) return fail(`We're not in ${i.metro} yet.`);
    if (m.active === false && m.slug !== existing?.metro_slug)
      return fail("That metro area isn't offered any more. Pick another one.");
    place = { metro_slug: m.slug, location: `SRID=4326;POINT(${m.lng} ${m.lat})` };
    // A home city picked under Service area is where distance is measured from; the metro is
    // then only for listings and pricing, so it doesn't move the home point.
    if (existing) {
      const { data: home } = await sb.from("vendors").select("home_place_id").eq("id", userId).maybeSingle();
      if (home?.home_place_id) place = { metro_slug: m.slug };
    }
  }
  const patch = Object.fromEntries(
    Object.entries({
      business_name: i.businessName,
      category: i.category,
      bio: i.bio,
      website: i.website,
      ...place,
    }).filter(([, v]) => v !== undefined)
  );

  const { error } = existing
    ? await sb.from("vendors").update(patch).eq("id", userId)
    : await sb.from("vendors").insert({ id: userId, ...patch });
  if (error) return fail(error.message);
  if (i.businessPhone !== undefined || i.businessEmail !== undefined) {
    const contact = Object.fromEntries(
      Object.entries({ phone: i.businessPhone, email: i.businessEmail }).filter(([, v]) => v !== undefined)
    );
    const { error: cErr } = await sb
      .from("vendor_business_contacts")
      .upsert({ vendor_id: userId, ...contact, updated_at: new Date().toISOString() }, { onConflict: "vendor_id" });
    if (cErr) return fail(cErr.message);
  }
  reembed(userId);
  const signupCreditCents = !existing && deps.admin ? await grantSignupCredit(deps.admin, userId) : 0;
  return ok({ profile: await getVendor(sb, userId), signupCreditCents });
}

export async function savePackages(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SavePackagesInput, input);
  if (!p.ok) return p;
  const { packages } = p.data;

  if (!(await getVendor(sb, userId))) return fail("Create the business profile first.");
  const { data, error } = await sb
    .from("vendor_packages")
    .insert(packages.map((x) => ({ ...x, vendor_id: userId })))
    .select("id, name, price");
  if (error) return fail(error.message);
  await syncPrices(sb, userId);
  reembed(userId);
  return ok({ saved: data });
}

export async function saveAddOns(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveAddOnsInput, input);
  if (!p.ok) return p;
  const { addOns } = p.data;

  if (!(await getVendor(sb, userId))) return fail("Create the business profile first.");
  const { data, error } = await sb
    .from("vendor_addons")
    .insert(addOns.map((a) => ({ ...a, vendor_id: userId })))
    .select("id, name, price");
  if (error) return fail(error.message);
  reembed(userId);
  return ok({ saved: data });
}

export async function publishProfile(sb: Sb, userId: string, input: unknown, ctx: ActionCtx = {}) {
  const p = parseInput(PublishProfileInput, input);
  if (!p.ok) return p;
  const { publish } = p.data;

  const v = await getVendor(sb, userId);
  if (!v) return fail("No profile yet.");
  // A listing couples can contact must belong to a real, verified account.
  if (publish && ctx.isGuest)
    return fail('Create a vendor account first: call requestSignUp with role "vendor".');
  if (publish && !v.vendor_packages.length) return fail("Add at least one package first.");
  await sb.from("vendors").update({ published: publish }).eq("id", userId);
  return ok({ published: publish });
}

// --- Editing what's already saved (the dashboard forms) ---------------------

const Id = z.uuid("That item doesn't exist.");

export const UpdatePackageInput = z.object({
  id: Id,
  name: z.string().min(1).max(80).optional(),
  description: z.string().max(800).nullable().optional(),
  price: z.number().int().positive().optional(),
  inclusions: z.array(z.string().max(120)).max(20).optional(),
});
export type UpdatePackageInput = z.input<typeof UpdatePackageInput>;

export const UpdateAddOnInput = z.object({
  id: Id,
  name: z.string().min(1).max(80).optional(),
  description: z.string().max(400).nullable().optional(),
  price: z.number().int().min(0).optional(),
});
export type UpdateAddOnInput = z.input<typeof UpdateAddOnInput>;

export const DeleteItemInput = z.object({ id: Id });
export type DeleteItemInput = z.input<typeof DeleteItemInput>;

const withoutId = (fields: { id: string } & Record<string, unknown>) =>
  Object.fromEntries(Object.entries(fields).filter(([k, v]) => k !== "id" && v !== undefined));

export async function updatePackage(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(UpdatePackageInput, input);
  if (!p.ok) return p;
  const patch = withoutId(p.data);
  if (!Object.keys(patch).length) return fail("Nothing to change.");
  const { data, error } = await sb
    .from("vendor_packages")
    .update(patch)
    .eq("id", p.data.id)
    .eq("vendor_id", userId)
    .select("id, name, price");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Package not found.");
  await syncPrices(sb, userId);
  reembed(userId);
  return ok({ saved: data[0] });
}

export async function deletePackage(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(DeleteItemInput, input);
  if (!p.ok) return p;
  // A live listing needs at least one package (publishProfile enforces the same on the way in).
  const v = await getVendor(sb, userId);
  if (v?.published && v.vendor_packages.length <= 1)
    return fail("Unpublish your listing before deleting your only package.");
  const { data, error } = await sb
    .from("vendor_packages")
    .delete()
    .eq("id", p.data.id)
    .eq("vendor_id", userId)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Package not found.");
  await syncPrices(sb, userId);
  reembed(userId);
  return ok({ deleted: p.data.id });
}

export async function updateAddOn(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(UpdateAddOnInput, input);
  if (!p.ok) return p;
  const patch = withoutId(p.data);
  if (!Object.keys(patch).length) return fail("Nothing to change.");
  const { data, error } = await sb
    .from("vendor_addons")
    .update(patch)
    .eq("id", p.data.id)
    .eq("vendor_id", userId)
    .select("id, name, price");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Add-on not found.");
  reembed(userId);
  return ok({ saved: data[0] });
}

export async function deleteAddOn(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(DeleteItemInput, input);
  if (!p.ok) return p;
  const { data, error } = await sb
    .from("vendor_addons")
    .delete()
    .eq("id", p.data.id)
    .eq("vendor_id", userId)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Add-on not found.");
  reembed(userId);
  return ok({ deleted: p.data.id });
}

export async function deleteTestimonial(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(DeleteItemInput, input);
  if (!p.ok) return p;
  const { data, error } = await sb
    .from("testimonials")
    .delete()
    .eq("id", p.data.id)
    .eq("vendor_id", userId)
    .select("id");
  if (error) return fail(error.message);
  if (!data?.length) return fail("Review not found.");
  reembed(userId);
  return ok({ deleted: p.data.id });
}
