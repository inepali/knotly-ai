// src/lib/venue.ts — Venue page constants, safe to import from client components.
export const VENUE_STATUSES = ["not_booked", "considering", "booked"] as const;
export type VenueStatus = (typeof VENUE_STATUSES)[number];

export const VENUE_RULES = [
  { key: "outside_catering", label: "Outside catering allowed" },
  { key: "outside_alcohol", label: "Outside alcohol allowed" },
  { key: "open_flames", label: "Candles / open flames allowed" },
  { key: "preferred_vendors_only", label: "Must use their preferred vendors" },
] as const;
export type VenueRuleKey = (typeof VENUE_RULES)[number]["key"];

/**
 * The status the page shows. The venue itself lives on couple_projects and can change from Our
 * Wedding, so it wins: a picked venue is at least "considering", and no venue means "not booked".
 */
export function effectiveStatus(stored: VenueStatus | null | undefined, hasVenue: boolean): VenueStatus {
  if (!hasVenue) return "not_booked";
  return stored === "booked" ? "booked" : "considering";
}
