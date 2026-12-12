// Our Wedding: who's planning (partner invite), the form, and "Post to vendors".
import { requireCouple } from "@/lib/couple-session";
import { getProject } from "@/lib/actions/wedding";
import WeddingForm, { type WeddingFormInitial, type WeddingProgress } from "@/components/dashboard/WeddingForm";
import { estimateProgress } from "@/lib/actions/posting";
import { loadCoupleEstimateCards } from "@/lib/estimates";
import { CATEGORY_SLUGS } from "@/lib/categories";
import { getPartnerState } from "@/lib/actions/partner";
import { loadWeddingContact } from "@/lib/actions/couple-contact";
import PartnerCard from "@/components/dashboard/PartnerCard";
import CoupleRequests from "@/components/requests/CoupleRequests";
import { loadCoupleRequests } from "@/lib/actions/direct-requests";
import { effectiveStatus, type VenueStatus } from "@/lib/venue";
import { loadMetros, metroChoices } from "@/lib/metros";

// Posting starts the vendor agents in the background (after the response); allow them time.
export const maxDuration = 300;

type Param = string | string[] | undefined;
const one = (p: Param) => (Array.isArray(p) ? p[0] : p);

// ?metro=charlotte-nc&need=photographer comes from a public listing page via sign-up. It only fills
// blanks on screen; nothing is saved until the couple saves or posts.
export default async function OurWeddingPage({ searchParams }: { searchParams: Promise<{ metro?: Param; need?: Param; joined?: Param; step?: Param }> }) {
  const { sb, userId } = await requireCouple();
  const prefill = await searchParams;
  const [project, allMetros, partners, contact] = await Promise.all([
    getProject(sb, userId),
    loadMetros(sb),
    getPartnerState(sb, userId),
    loadWeddingContact(sb),
  ]);
  // Active metros, plus the one this wedding already has even if it was switched off.
  const metros = metroChoices(allMetros, project?.metro_slug);
  const { data: needs } = project
    ? await sb.from("project_needs").select("category, budget, service_hours").eq("project_id", project.id)
    : { data: [] };
  const { data: venueDetails } = project
    ? await sb.from("couple_venue_details").select("status").eq("project_id", project.id).maybeSingle()
    : { data: null };
  // For the tracker's last two steps (display only): estimates so far, and which vendor types are booked.
  const [estimates, cards, { data: bookedRows }] = await Promise.all([
    estimateProgress(sb, userId),
    loadCoupleEstimateCards(sb),
    project
      ? sb.from("budget_items").select("category").eq("project_id", project.id).not("booked", "is", null)
      : Promise.resolve({ data: [] as { category: string }[] }),
  ]);
  // Direct requests to one vendor (client-direct-request-spec.md). Limits come from Admin → Pricing.
  const { data: limits } = await sb
    .from("pricing_config")
    .select("direct_request_msg_limit, direct_request_max_reoffers, default_request_cap")
    .is("metro_slug", null)
    .maybeSingle();
  const requestLimits = limits as { direct_request_msg_limit: number; direct_request_max_reoffers: number; default_request_cap: number } | null;
  const requests = project ? await loadCoupleRequests(sb, requestLimits?.direct_request_max_reoffers ?? 0) : [];
  const { data: capNeeds } = project
    ? await sb.from("project_needs").select("category, estimate_cap").eq("project_id", project.id)
    : { data: [] };
  const caps = await Promise.all(
    ((capNeeds ?? []) as { category: string; estimate_cap: number }[]).map(async (n) => {
      const { data: used } = await sb.rpc("request_slots_used", { p_project: project!.id, p_category: n.category });
      return { category: n.category, cap: n.estimate_cap, used: typeof used === "number" ? used : 0 };
    })
  );

  const progress: WeddingProgress = {
    estimates: estimates.ok
      ? estimates.data.categories.map((c) => ({ category: c.category, estimates: c.estimates, cap: c.cap, waiting: c.waiting, remaining: c.remaining }))
      : [],
    cards,
    bookedCategories: [...new Set((bookedRows ?? []).map((r: { category: string }) => r.category))],
  };

  const initial: WeddingFormInitial = {
    partnerNames: project?.partner_names ?? "",
    weddingDate: project?.wedding_date ?? "",
    metro: project?.metro_slug ?? "",
    venue: project?.venue ?? "",
    venueAddress: project?.venue_address ?? null,
    venueStatus: effectiveStatus((venueDetails as { status: VenueStatus } | null)?.status, !!project?.venue),
    area: project?.area_label ?? "",
    guestCount: project?.guest_count ?? null,
    budgetTotal: project?.budget_total ?? null,
    style: project?.style ?? "",
    loveStory: project?.love_story ?? "",
    projectDetails: project?.project_details ?? "",
    needs: (needs ?? []).map((n: { category: string; budget: number | null; service_hours: number | null }) => {
      const c = caps.find((x) => x.category === n.category);
      return { category: n.category, budget: n.budget, hours: n.service_hours, cap: c?.cap, used: c?.used };
    }),
    defaultCap: requestLimits?.default_request_cap ?? 5,
    postedAt: project?.posted_at ?? null,
    contact,
  };

  const metroParam = one(prefill.metro);
  if (!initial.metro && metroParam && metros.some((m) => m.slug === metroParam && m.active)) initial.metro = metroParam;
  const needParam = one(prefill.need);
  if (needParam && (CATEGORY_SLUGS as readonly string[]).includes(needParam) && !initial.needs.some((n) => n.category === needParam)) {
    initial.needs.push({ category: needParam, budget: null, hours: null, cap: initial.defaultCap });
  }

  const partnerData = project && partners.ok ? partners.data : null;
  const invitee = project && partnerData ? secondName(project.partner_names, partnerData.owner?.full_name ?? null) : "";
  const other = partnerData ? (partnerData.isOwner ? partnerData.partner : partnerData.owner) : null;
  const partnerLabel = partnerData?.partner
    ? `Planning with ${other?.full_name?.split(" ")[0] || "your partner"}`
    : partnerData?.invite
      ? "Invite sent"
      : `+ Invite ${invitee || "your partner"}`;

  return (
    <div>
      {/* The header (names, date, days to go, invite) is part of the form so it updates as you type. Before the
          wedding is saved there's nothing to share yet, so the invite appears after the first save. */}
      <WeddingForm
        initial={initial}
        metros={metros}
        today={todayInCarolinas()}
        progress={progress}
        // ?step=4 opens "Estimates in" (old Estimates links and notifications land there).
        startStep={Number(one(prefill.step)) || undefined}
        partnerLabel={partnerLabel}
        partnerSlot={
          partnerData ? <PartnerCard {...partnerData} suggestedName={invitee} justJoined={one(prefill.joined) === "1"} /> : undefined
        }
      />
      <CoupleRequests cards={requests} msgLimit={requestLimits?.direct_request_msg_limit ?? 0} />
    </div>
  );
}

/** Server component: "today" is the request date in the Carolinas (YYYY-MM-DD). */
function todayInCarolinas() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

/** "Emma & Jake" with Emma signed in → "Jake" (prefills the invite). */
function secondName(names: string | null, ownerName: string | null) {
  const parts = (names ?? "").split(/\s*(?:&|\band\b|\+)\s*/i).map((x) => x.trim()).filter(Boolean);
  if (parts.length !== 2) return "";
  const first = ownerName?.trim().split(/\s+/)[0]?.toLowerCase();
  return first && parts[0].toLowerCase().startsWith(first) ? parts[1] : first && parts[1].toLowerCase().startsWith(first) ? parts[0] : parts[1];
}
