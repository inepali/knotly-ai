// Venue: where the wedding is, plus contact, cost, rules and day-of details (venue-page-spec.md).
// The venue itself is the same one Our Wedding shows (couple_projects); details are their own table.
import { requireCouple } from "@/lib/couple-session";
import { effectiveStatus, loadVenue } from "@/lib/actions/venue";
import VenueForm, { type VenueFormInitial } from "@/components/dashboard/VenueForm";

export default async function VenuePage() {
  const { sb, userId } = await requireCouple();
  const { project, details } = await loadVenue(sb, userId);
  const { data: budgetLine } = project
    ? await sb.from("budget_items").select("booked").eq("project_id", project.id).eq("category", "venue").is("label", null).maybeSingle()
    : { data: null };

  const initial: VenueFormInitial = {
    status: effectiveStatus(details?.status, !!project?.venue),
    venue: project?.venue ?? "",
    venuePlaceId: project?.venue_place_id ?? null,
    venueAddress: project?.venue_address ?? null,
    area: project?.area_label ?? "",
    areaPlaceId: project?.area_place_id ?? null,
    postedAt: project?.posted_at ?? null,
    guestCount: project?.guest_count ?? null,
    budgetBooked: (budgetLine as { booked: number | null } | null)?.booked ?? null,
    contactName: details?.contact_name ?? "",
    contactPhone: details?.contact_phone ?? "",
    contactEmail: details?.contact_email ?? "",
    website: details?.website ?? "",
    totalUsd: details?.total_usd ?? null,
    depositUsd: details?.deposit_usd ?? null,
    balanceDueOn: details?.balance_due_on ?? "",
    capacity: details?.capacity ?? null,
    setting: details?.setting ?? null,
    rainPlan: details?.rain_plan ?? "",
    accessTime: details?.access_time?.slice(0, 5) ?? "",
    endTime: details?.end_time?.slice(0, 5) ?? "",
    rules: details?.rules ?? {},
    ceremonyElsewhere: !!(details?.ceremony_name || details?.ceremony_place_id),
    ceremonyName: details?.ceremony_name ?? "",
    ceremonyPlaceId: details?.ceremony_place_id ?? null,
    ceremonyAddress: details?.ceremony_address ?? null,
    guestDirections: details?.guest_directions ?? "",
    guestParking: details?.guest_parking ?? "",
    guestAccessibility: details?.guest_accessibility ?? "",
    notes: details?.notes ?? "",
  };

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Venue</h1>
      <p className="mt-1 text-sm text-gray-600">
        Where you&apos;re getting married. Your venue also shows on Our Wedding and is what vendors use to check travel.
      </p>
      <VenueForm initial={initial} />
    </div>
  );
}
