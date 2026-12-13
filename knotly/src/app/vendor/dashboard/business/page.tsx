// Business: the listing couples see, and the publish switch.
import { requireVendor } from "@/lib/vendor-session";
import BusinessForm from "@/components/dashboard/BusinessForm";
import ServiceAreaForm from "@/components/dashboard/ServiceAreaForm";
import SocialLinksForm from "@/components/dashboard/SocialLinksForm";
import { listSocialLinks } from "@/lib/actions/social-links";
import VendorScoreCard from "@/components/vendor/VendorScoreCard";
import type { ScoreParts } from "@/lib/knotly-score";
import { requestSiteUrl } from "@/lib/site";
import { vendorPath } from "@/lib/vendor-seo";
import { listConnectedClients, listReviewRequests } from "@/lib/actions/review-requests";
import { latestCategoryRequest } from "@/lib/actions/category-lock";
import { loadMetros, metroChoices } from "@/lib/metros";
import { loadMyFounderStatus } from "@/lib/founders";
import CoverageAreasSection from "@/components/dashboard/CoverageAreasSection";
import { loadCoverageAreas } from "@/lib/actions/coverage-areas";
import { supabaseAdmin } from "@/lib/supabase/admin";

export default async function BusinessPage(props: PageProps<"/vendor/dashboard/business">) {
  const { sb, userId } = await requireVendor();
  const sp = await props.searchParams;
  const coverageNotice = sp.coverage === "added" ? "added" : sp.coverage === "canceled" ? "canceled" : null;
  const [{ data: vendor }, allMetros, { data: slugRow }] = await Promise.all([
    sb
      .from("vendors")
      .select(
        "business_name, category, bio, metro_slug, website, published, vendor_packages(id), testimonials(id, author_name, rating, body, verified, source, created_at)"
      )
      .eq("id", userId)
      .maybeSingle(),
    loadMetros(sb),
    // Separate so the page still works before the slug migration has run (this just returns nothing).
    sb.from("vendors").select("slug").eq("id", userId).maybeSingle(),
  ]);
  const { data: area } = await sb
    .from("vendors")
    .select(
      "home_city_label, home_place_id, service_radius_miles, extra_reach_miles, travel_fee_cents, accommodation_fee_cents, accommodation_after_miles"
    )
    .eq("id", userId)
    .maybeSingle();
  const metros = metroChoices(allMetros, vendor?.metro_slug);
  const metro = allMetros.find((m) => m.slug === vendor?.metro_slug) as
    | { name: string; state: string }
    | undefined;
  const dollars = (c: number | null) => (c == null ? null : Math.round(c / 100));
  const [clients, reviewRequests, socialLinks, { data: score }, { data: lockRow }, categoryRequest] = await Promise.all([
    listConnectedClients(sb, userId),
    listReviewRequests(sb, userId),
    listSocialLinks(sb, userId),
    sb.from("vendor_scores").select("score, parts, review_count").eq("vendor_id", userId).maybeSingle(),
    // Separate so the page still works before the category-lock migration has run.
    sb.from("vendors").select("category_locked_at").eq("id", userId).maybeSingle(),
    latestCategoryRequest(sb, userId),
  ]);
  // Business phone/email (vendor-only table) and the sign-in email they fall back to.
  const [{ data: contact }, { data: me }, founder] = await Promise.all([
    sb.from("vendor_business_contacts").select("phone, email").eq("vendor_id", userId).maybeSingle(),
    sb.from("profiles").select("email").eq("id", userId).maybeSingle(),
    // Founder Member badge next to the business name (founder-vendors-spec.md v2 §4).
    loadMyFounderStatus(sb),
  ]);
  // Paid extra cities and metros (vendor-coverage-areas-spec.md). Null before the migration runs.
  const coverage = vendor ? await loadCoverageAreas(sb, supabaseAdmin, userId).catch(() => null) : null;
  const categoryLocked = !!(lockRow as { category_locked_at?: string | null } | null)?.category_locked_at;
  const publicPath = vendor ? vendorPath({ slug: slugRow?.slug, metro_slug: vendor.metro_slug, category: vendor.category }) : null;

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Business</h1>
      <p className="mt-1 text-sm text-gray-600">
        This is what couples see once you&apos;re live. Add packages on the Packages page, then publish.
      </p>
      <BusinessForm
        metros={metros}
        publicPath={publicPath}
        publicUrl={publicPath ? `${await requestSiteUrl()}${publicPath}` : null}
        vendor={
          vendor && {
            businessName: vendor.business_name,
            category: vendor.category,
            bio: vendor.bio ?? "",
            metro: vendor.metro_slug ?? "",
            website: vendor.website ?? "",
            businessPhone: (contact?.phone as string | null) ?? "",
            businessEmail: (contact?.email as string | null) ?? "",
            loginEmail: (me?.email as string | null) ?? "",
            published: vendor.published,
            categoryLocked,
            categoryRequest,
            isFounder: !!founder?.isFounder,
            packageCount: vendor.vendor_packages.length,
            reviews: [...vendor.testimonials].sort((a, b) => b.created_at.localeCompare(a.created_at)),
            clients,
            reviewRequests,
          }
        }
      />
      {vendor && area && (
        <ServiceAreaForm
          fallbackCity={metro ? `${metro.name}, ${metro.state}` : null}
          initial={{
            homeCity: area.home_city_label ?? "",
            homePlaceId: area.home_place_id ?? null,
            primaryMiles: area.service_radius_miles ?? 50,
            extraReachMiles: area.extra_reach_miles ?? 40,
            travelFee: dollars(area.travel_fee_cents),
            accommodationFee: dollars(area.accommodation_fee_cents),
            accommodationAfterMiles: area.accommodation_after_miles ?? null,
          }}
        />
      )}
      {vendor && area && coverage && (
        <CoverageAreasSection
          {...coverage}
          notice={coverageNotice}
          homeSummary={`${area.home_city_label || (metro ? `${metro.name}, ${metro.state}` : "Your")} home base (${
            area.service_radius_miles ?? 50
          } + ${area.extra_reach_miles ?? 40} mi)`}
        />
      )}
      {vendor && <SocialLinksForm links={socialLinks} />}
      {vendor && (
        <VendorScoreCard
          score={(score?.score as number | undefined) ?? null}
          parts={(score?.parts as ScoreParts | undefined) ?? null}
          reviewCount={(score?.review_count as number | undefined) ?? 0}
        />
      )}
    </div>
  );
}
