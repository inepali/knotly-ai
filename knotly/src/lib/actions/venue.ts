// src/lib/actions/venue.ts — the couple's Venue page (venue-page-spec.md).
// The venue's name and location live on couple_projects and are saved through the Our Wedding
// save (saveWeddingForm), so both pages always show the same venue. This file saves the extra
// details in couple_venue_details.
import { z } from "zod";
import { getProject, type LookupPlace } from "./wedding";
import { fail, ok, parseInput, type Sb } from "./result";
import { VENUE_RULES, VENUE_STATUSES, effectiveStatus, type VenueRuleKey, type VenueStatus } from "@/lib/venue";

export { VENUE_RULES, VENUE_STATUSES, effectiveStatus, type VenueRuleKey, type VenueStatus };

// Empty text means "clear it".
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((s) => s || null);
const usd = z.number().int().min(0).max(10_000_000).nullish().transform((n) => n ?? null);
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 16:00.")
  .or(z.literal(""))
  .nullish()
  .transform((s) => s || null);
const Tri = z.boolean().nullable();
const PlaceId = z.string().regex(/^[A-Za-z0-9_-]{10,300}$/, "Pick the place from the list again.");

export const SaveVenueDetailsInput = z
  .object({
    status: z.enum(VENUE_STATUSES),
    contactName: text(120),
    contactPhone: text(40),
    contactEmail: text(254).refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email."),
    website: text(500),
    totalUsd: usd,
    depositUsd: usd,
    balanceDueOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2027-05-01.")
      .or(z.literal(""))
      .nullish()
      .transform((s) => s || null),
    capacity: z.number().int().min(1).max(5000).nullish().transform((n) => n ?? null),
    setting: z.enum(["indoor", "outdoor", "both"]).nullish().transform((s) => s ?? null),
    rainPlan: text(1000),
    accessTime: time,
    endTime: time,
    // true = yes, false = no, null/missing = not sure
    rules: z
      .object({
        outside_catering: Tri,
        outside_alcohol: Tri,
        open_flames: Tri,
        preferred_vendors_only: Tri,
      } satisfies Record<VenueRuleKey, typeof Tri>)
      .partial()
      .default({}),
    ceremonyElsewhere: z.boolean().default(false),
    ceremonyName: text(200),
    ceremonyPlaceId: PlaceId.nullish(),
    placesSession: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).nullish(),
    guestDirections: text(1000),
    guestParking: text(1000),
    guestAccessibility: text(1000),
    notes: text(2000),
  })
  .refine((v) => v.depositUsd === null || v.totalUsd === null || v.depositUsd <= v.totalUsd, {
    message: "The deposit can't be more than the total cost.",
    path: ["depositUsd"],
  });
export type SaveVenueDetailsInput = z.input<typeof SaveVenueDetailsInput>;

export type VenueDetails = {
  status: VenueStatus;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  website: string | null;
  total_usd: number | null;
  deposit_usd: number | null;
  balance_due_on: string | null;
  capacity: number | null;
  setting: "indoor" | "outdoor" | "both" | null;
  rain_plan: string | null;
  access_time: string | null;
  end_time: string | null;
  rules: Partial<Record<VenueRuleKey, boolean | null>>;
  ceremony_place_id: string | null;
  ceremony_name: string | null;
  ceremony_address: string | null;
  guest_directions: string | null;
  guest_parking: string | null;
  guest_accessibility: string | null;
  notes: string | null;
};

/** The wedding plus its venue details (null until first saved). RLS keeps it to their own wedding. */
export async function loadVenue(sb: Sb, userId: string) {
  const project = await getProject(sb, userId);
  if (!project) return { project: null, details: null };
  const { data } = await sb.from("couple_venue_details").select("*").eq("project_id", project.id).maybeSingle();
  return { project, details: (data as VenueDetails | null) ?? null };
}

/**
 * Save the details card. Call after the venue/area itself was saved (so the wedding exists and
 * the status matches it). A booked venue marks the "venue" need booked, which ticks the
 * "Book a venue" checklist task through the existing trigger.
 */
export async function saveVenueDetails(sb: Sb, userId: string, input: unknown, deps: { lookupPlace?: LookupPlace } = {}) {
  const p = parseInput(SaveVenueDetailsInput, input);
  if (!p.ok) return p;
  const i = p.data;

  const project = await getProject(sb, userId);
  if (!project) return fail("Save your wedding first.");
  const hasVenue = !!project.venue;
  const status = effectiveStatus(i.status, hasVenue);

  const { data: existing } = await sb
    .from("couple_venue_details")
    .select("ceremony_place_id, ceremony_name, ceremony_address")
    .eq("project_id", project.id)
    .maybeSingle();

  // Ceremony site: the server looks a picked place up again; browser coordinates are never used.
  let ceremony = { ceremony_place_id: null as string | null, ceremony_name: null as string | null, ceremony_address: null as string | null };
  if (i.ceremonyElsewhere) {
    if (i.ceremonyPlaceId && i.ceremonyPlaceId === existing?.ceremony_place_id) {
      ceremony = { ceremony_place_id: existing.ceremony_place_id, ceremony_name: existing.ceremony_name, ceremony_address: existing.ceremony_address };
    } else if (i.ceremonyPlaceId && deps.lookupPlace) {
      const place = await deps.lookupPlace(i.ceremonyPlaceId, "venue", i.placesSession);
      if (!place) return fail("We couldn't find that ceremony location. Pick it from the list again.");
      ceremony = { ceremony_place_id: place.placeId, ceremony_name: place.name, ceremony_address: place.address };
    } else {
      ceremony.ceremony_name = i.ceremonyName;
    }
  }

  const row = {
    project_id: project.id,
    status,
    contact_name: i.contactName,
    contact_phone: i.contactPhone,
    contact_email: i.contactEmail,
    website: i.website,
    total_usd: i.totalUsd,
    deposit_usd: i.depositUsd,
    balance_due_on: i.balanceDueOn,
    capacity: i.capacity,
    setting: i.setting,
    rain_plan: i.setting === "outdoor" || i.setting === "both" ? i.rainPlan : null,
    access_time: i.accessTime,
    end_time: i.endTime,
    rules: Object.fromEntries(Object.entries(i.rules).filter(([, v]) => v === true || v === false)),
    ...ceremony,
    guest_directions: i.guestDirections,
    guest_parking: i.guestParking,
    guest_accessibility: i.guestAccessibility,
    notes: i.notes,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await sb.from("couple_venue_details").upsert(row, { onConflict: "project_id" }).select().single();
  if (error) return fail(error.message);

  let needBooked = false;
  if (status === "booked") {
    const { data: needs, error: needError } = await sb
      .from("project_needs")
      .update({ status: "booked" })
      .eq("project_id", project.id)
      .eq("category", "venue")
      .neq("status", "booked")
      .select("category");
    if (needError) return fail(needError.message);
    needBooked = (needs ?? []).length > 0;
  }
  return ok({ details: data as VenueDetails, status, needBooked });
}
