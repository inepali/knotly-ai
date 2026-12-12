// src/lib/actions/wedding.ts — the couple's wedding details (shared by the dashboard forms).
import { z } from "zod";
import { Category, resolveMetro } from "@/agent/shared";
import { fail, ok, parseInput, type Sb } from "./result";

/** Looks up a place the browser picked (src/lib/places.ts placeDetails). Injected so this file
 * stays free of server-only imports; without it, picked places are saved as plain text. */
export type LookupPlace = (
  placeId: string,
  kind: "venue" | "city",
  sessionToken?: string | null
) => Promise<{ placeId: string; name: string; address: string | null; label: string; lat: number; lng: number } | null>;
export type WeddingDeps = { lookupPlace?: LookupPlace };

export const SaveWeddingDetailsInput = z.object({
  partnerNames: z.string().optional().describe('e.g. "Priya & Sam"'),
  weddingDate: z
    .string()
    .optional()
    .describe("YYYY-MM-DD; use the 1st if only the month is known"),
  metro: z.string().optional().describe('City, e.g. "Charlotte"'),
  venue: z
    .string()
    .optional()
    .describe('Venue name once booked or chosen, e.g. "Crystal Ballroom"'),
  guestCount: z.number().int().positive().optional(),
  budgetTotal: z.number().int().positive().optional().describe("Total budget in USD"),
  style: z.string().optional().describe('Their words, e.g. "boho, outdoor"'),
  loveStory: z.string().max(2000).optional().describe("Their story, in their words; empty clears it"),
  projectDetails: z.string().max(2000).optional().describe("Details and expectations for vendors; empty clears it"),
  needs: z.array(Category).optional().describe("Vendor types still needed"),
});
export type SaveWeddingDetailsInput = z.input<typeof SaveWeddingDetailsInput>;

const PlaceId = z.string().regex(/^[A-Za-z0-9_-]{10,300}$/, "Pick the place from the list again.");

// The Our Wedding form also sets an optional budget per needed category. `budget: null` clears it.
// Where the wedding is (vendor-service-area-spec.md): a venue picked from Google Places, or, before
// booking, the wedding area. Sending `venuePlaceId` (even null) means "this is the venue now":
// null clears the saved location, so typed-over text is never measured as the old place.
export const SaveWeddingFormInput = SaveWeddingDetailsInput.extend({
  venuePlaceId: PlaceId.nullable().optional(),
  venueNotBooked: z.boolean().optional(),
  area: z.string().trim().max(200).optional(),
  areaPlaceId: PlaceId.nullable().optional(),
  placesSession: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).nullable().optional(),
  needBudgets: z
    .array(
      z.object({
        category: Category,
        budget: z.number().int().positive().nullable(),
        hours: z.number().int().min(1).max(24).nullable().optional(), // hours of service wanted
        // How many vendors (estimates + direct requests) for this category; never below what's in use.
        cap: z.number().int().min(1).max(50).optional(),
      })
    )
    .max(40)
    .optional(),
});
export type SaveWeddingFormInput = z.input<typeof SaveWeddingFormInput>;

/** The couple's wedding — as its owner or the invited partner (RLS keeps it to their own), or null. */
// For a couple, RLS returns only the one wedding they're a member of (vendors' "contacted
// weddings" rule never applies to couple accounts), so no owner filter is needed.
export async function getProject(sb: Sb, userId: string) {
  void userId; // kept for callers; the database knows who's signed in
  const { data } = await sb.from("couple_projects").select("*").limit(1).maybeSingle();
  return data;
}

/**
 * First save: add the wedding, then read it back. Not insert().select(): a couple may only read a
 * wedding they're a member of, and the owner membership is added by an AFTER INSERT trigger
 * (couple_projects_owner_member), which runs after RETURNING is checked, so asking for the new row
 * back fails with "new row violates row-level security policy". By the second query it's there.
 */
async function createWedding(sb: Sb, userId: string, patch: Record<string, unknown>) {
  const { error } = await sb.from("couple_projects").insert({ couple_id: userId, ...patch });
  if (error) return { data: null, error };
  const { data, error: readError } = await sb.from("couple_projects").select("*").limit(1).maybeSingle();
  if (readError) return { data: null, error: readError };
  if (!data) return { data: null, error: { message: "We couldn't load your wedding. Please try again." } };
  return { data, error: null };
}

export async function getMyWedding(sb: Sb, userId: string) {
  return ok((await getProject(sb, userId)) ?? { empty: true });
}

const WEDDING_FIELDS = [
  "partner_names",
  "wedding_date",
  "metro_slug",
  "guest_count",
  "budget_total",
  "style",
  "needs",
];

type Needs = { needs?: string[]; needBudgets?: { category: string; budget: number | null; hours?: number | null; cap?: number }[] };

// Keep project_needs (one row per needed category, with its budget and estimate cap) in
// step with what was saved. A removed need loses its row; a kept one keeps its cap.
async function syncNeeds(sb: Sb, projectId: string, { needs, needBudgets }: Needs) {
  if (needs) {
    const { data: rows } = await sb.from("project_needs").select("category").eq("project_id", projectId);
    const gone = (rows ?? []).map((r: { category: string }) => r.category).filter((c) => !needs.includes(c));
    if (gone.length) {
      const { error } = await sb.from("project_needs").delete().eq("project_id", projectId).in("category", gone);
      if (error) return error.message;
    }
    if (needs.length) {
      const { error } = await sb
        .from("project_needs")
        .upsert(
          needs.map((category) => ({ project_id: projectId, category })),
          { onConflict: "project_id,category", ignoreDuplicates: true }
        );
      if (error) return error.message;
    }
  }
  for (const b of needBudgets ?? []) {
    const patch: Record<string, unknown> = b.hours === undefined ? { budget: b.budget } : { budget: b.budget, service_hours: b.hours };
    if (b.cap !== undefined) {
      // The cap can't go below vendors already in play (open requests, live estimates).
      const { data: used } = await sb.rpc("request_slots_used", { p_project: projectId, p_category: b.category });
      patch.estimate_cap = Math.max(b.cap, typeof used === "number" ? used : 0);
    }
    const { error } = await sb
      .from("project_needs")
      .update(patch)
      .eq("project_id", projectId)
      .eq("category", b.category);
    if (error) return error.message;
  }
  return null;
}

type Saved = z.output<typeof SaveWeddingDetailsInput> &
  Pick<Needs, "needBudgets"> &
  Partial<Pick<z.output<typeof SaveWeddingFormInput>, "venuePlaceId" | "venueNotBooked" | "area" | "areaPlaceId" | "placesSession">>;

const point = (p: { lat: number; lng: number }) => `SRID=4326;POINT(${p.lng} ${p.lat})`;

/** Location columns for what was sent. Undefined keys are left alone; `{}` changes nothing. */
async function locationPatch(i: Saved, existing: Record<string, unknown> | null, deps: WeddingDeps) {
  const patch: Record<string, unknown> = {};
  const lookup = deps.lookupPlace;
  if (i.venueNotBooked) {
    Object.assign(patch, { venue: null, venue_place_id: null, venue_address: null, venue_point: null });
  } else if (i.venuePlaceId !== undefined) {
    if (i.venuePlaceId && i.venuePlaceId === existing?.venue_place_id) {
      // unchanged pick: nothing to look up
    } else if (i.venuePlaceId && lookup) {
      const p = await lookup(i.venuePlaceId, "venue", i.placesSession);
      if (!p) return { error: "We couldn't find that venue. Pick it from the list again." };
      Object.assign(patch, { venue: p.name, venue_place_id: p.placeId, venue_address: p.address, venue_point: point(p) });
    } else {
      Object.assign(patch, { venue_place_id: null, venue_address: null, venue_point: null });
    }
  }
  if (i.areaPlaceId !== undefined || i.area !== undefined) {
    if (i.areaPlaceId && i.areaPlaceId === existing?.area_place_id) {
      // unchanged
    } else if (i.areaPlaceId && lookup) {
      const p = await lookup(i.areaPlaceId, "city", i.placesSession);
      if (!p) return { error: "We couldn't find that area. Pick it from the list again." };
      Object.assign(patch, { area_label: p.label, area_place_id: p.placeId, area_point: point(p) });
    } else {
      Object.assign(patch, { area_label: i.area?.trim() || null, area_place_id: null, area_point: null });
    }
  }
  return { patch };
}

const LOCATION_COLUMNS = ["venue_point", "area_point"] as const;

async function persist(sb: Sb, userId: string, i: Saved, deps: WeddingDeps = {}) {
  let metro_slug: string | undefined;
  let metroInactive = false;
  if (i.metro) {
    const m = await resolveMetro(sb, i.metro);
    if (!m) return fail(`We're not in ${i.metro} yet. Pick a metro area from the list.`);
    metro_slug = m.slug;
    metroInactive = m.active === false;
  }
  // Keep only the fields that were sent
  const patch = Object.fromEntries(
    Object.entries({
      partner_names: i.partnerNames,
      wedding_date: i.weddingDate,
      metro_slug,
      venue: i.venue,
      guest_count: i.guestCount,
      budget_total: i.budgetTotal,
      style: i.style,
      love_story: i.loveStory,
      project_details: i.projectDetails,
      needs: i.needs,
    }).filter(([, v]) => v !== undefined)
  );

  const existing = await getProject(sb, userId);
  // A metro that's been switched off can stay on a wedding that already has it, but can't be newly picked.
  if (metroInactive && existing?.metro_slug !== metro_slug)
    return fail("That metro area isn't offered any more. Pick another one.");
  const loc: { error?: string; patch?: Record<string, unknown> } = await locationPatch(i, existing, deps);
  if (loc.error) return fail(loc.error);
  const locPatch = loc.patch ?? {};
  Object.assign(patch, locPatch);
  const { data, error } = existing
    ? await sb.from("couple_projects").update(patch).eq("id", existing.id).select().single()
    : await createWedding(sb, userId, patch);
  if (error) return fail(error.message);
  const locationChanged = LOCATION_COLUMNS.some((k) => k in locPatch);

  if (i.needs || i.needBudgets?.length) {
    const needsError = await syncNeeds(sb, data.id, i);
    if (needsError) return fail(needsError);
  }

  const missing = WEDDING_FIELDS.filter(
    (k) => !data[k] || (Array.isArray(data[k]) && data[k].length === 0)
  );
  return ok({ wedding: data, missing, locationChanged });
}

export async function saveWeddingDetails(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveWeddingDetailsInput, input);
  if (!p.ok) return p;
  return persist(sb, userId, p.data);
}

/** The Our Wedding form: the same save, plus a budget per needed category. */
export async function saveWeddingForm(sb: Sb, userId: string, input: unknown, deps: WeddingDeps = {}) {
  const p = parseInput(SaveWeddingFormInput, input);
  if (!p.ok) return p;
  return persist(sb, userId, p.data, deps);
}

/** Before posting: vendors need to know where the wedding is (venue or area), once Places is on. */
export function locationMissing(project: Record<string, unknown> | null, placesOn: boolean) {
  if (!placesOn || !project) return false;
  return !project.venue_point && !project.area_point;
}
