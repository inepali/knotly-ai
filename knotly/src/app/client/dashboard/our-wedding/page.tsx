// Our Wedding: who's planning (partner invite), the form, and "Post to vendors".
import { requireCouple } from "@/lib/couple-session";
import { getProject } from "@/lib/actions/wedding";
import WeddingForm, { type WeddingFormInitial } from "@/components/dashboard/WeddingForm";
import { CATEGORY_SLUGS } from "@/lib/categories";
import { getPartnerState } from "@/lib/actions/partner";
import PartnerCard from "@/components/dashboard/PartnerCard";
import { effectiveStatus, type VenueStatus } from "@/lib/venue";

// Posting starts the vendor agents in the background (after the response); allow them time.
export const maxDuration = 300;

type Param = string | string[] | undefined;
const one = (p: Param) => (Array.isArray(p) ? p[0] : p);

// ?metro=charlotte-nc&need=photographer comes from a public listing page via sign-up. It only fills
// blanks on screen; nothing is saved until the couple saves or posts.
export default async function OurWeddingPage({ searchParams }: { searchParams: Promise<{ metro?: Param; need?: Param; joined?: Param }> }) {
  const { sb, userId } = await requireCouple();
  const prefill = await searchParams;
  const [project, { data: metros }, partners] = await Promise.all([
    getProject(sb, userId),
    sb.from("metros").select("slug, name, state").order("name"),
    getPartnerState(sb, userId),
  ]);
  const { data: needs } = project
    ? await sb.from("project_needs").select("category, budget, service_hours").eq("project_id", project.id)
    : { data: [] };
  const { data: venueDetails } = project
    ? await sb.from("couple_venue_details").select("status").eq("project_id", project.id).maybeSingle()
    : { data: null };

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
    needs: (needs ?? []).map((n: { category: string; budget: number | null; service_hours: number | null }) => ({
      category: n.category,
      budget: n.budget,
      hours: n.service_hours,
    })),
    postedAt: project?.posted_at ?? null,
  };

  const metroParam = one(prefill.metro);
  if (!initial.metro && metroParam && (metros ?? []).some((m: { slug: string }) => m.slug === metroParam)) initial.metro = metroParam;
  const needParam = one(prefill.need);
  if (needParam && (CATEGORY_SLUGS as readonly string[]).includes(needParam) && !initial.needs.some((n) => n.category === needParam)) {
    initial.needs.push({ category: needParam, budget: null, hours: null });
  }

  return (
    <div>
      <h1 className="font-display text-3xl font-bold tracking-tight">Our Wedding</h1>
      <p className="mt-1 text-[0.9375rem] text-gray-600">Fill in what you know. Post to vendors when you&apos;re ready.</p>
      {/* Before the wedding is saved there's nothing to share yet; the card appears after the first save. */}
      {project && partners.ok && (
        <PartnerCard
          {...partners.data}
          suggestedName={secondName(project.partner_names, partners.data.owner?.full_name ?? null)}
          justJoined={one(prefill.joined) === "1"}
        />
      )}
      {/* Request time on the server; the form only uses it for the "days to go" count. */}
      <WeddingForm initial={initial} metros={metros ?? []} today={todayInCarolinas()} />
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
