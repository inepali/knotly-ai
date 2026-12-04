// src/agent/vendor/context-area.ts — a vendor's service area and fees past it, as the agent, the
// pricing and the Leads page read them (vendor-service-area-spec.md). Pure, so tests and pages can use it.

export type AreaRow = {
  service_radius_miles: number | null;
  extra_reach_miles: number | null;
  home_city_label: string | null;
  travel_fee_cents: number | null;
  accommodation_fee_cents: number | null;
  accommodation_after_miles: number | null;
} | null;

export function serviceAreaOf(a: AreaRow) {
  const primaryMiles = a?.service_radius_miles ?? 50;
  return {
    primaryMiles,
    reachMiles: primaryMiles + (a?.extra_reach_miles ?? 0),
    homeCity: a?.home_city_label ?? null,
    travelFeeCents: a?.travel_fee_cents ?? null,
    accommodationFeeCents: a?.accommodation_fee_cents ?? null,
    accommodationAfterMiles: a?.accommodation_after_miles ?? primaryMiles,
  };
}
export type ServiceArea = ReturnType<typeof serviceAreaOf>;
