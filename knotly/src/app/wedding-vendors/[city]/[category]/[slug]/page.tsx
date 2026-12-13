// src/app/wedding-vendors/[city]/[category]/[slug]/page.tsx — a vendor's public, search-friendly
// page: anyone (and search engines) can read it. Only published vendors have one. The private
// /vendors/[id] page (for couples with an estimate) is separate and stays out of search.
import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { categoryLabel } from "@/lib/categories";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { reviewBadge } from "@/lib/review-requests";
import { googleProfileUrl, jsonLdString, vendorDescription, vendorJsonLd, vendorPath, vendorTitle } from "@/lib/vendor-seo";
import { cityPath, coupleCtaLink, isIndexableVendor, listingNoun, listingPath, lowerNoun } from "@/lib/listing";
import { isPublicRelease } from "@/lib/release";
import { isPublicVendor } from "@/lib/public-listing";
import { Breadcrumbs, FounderBadge, RatingBadge, VerifiedBadge } from "@/components/listing/ListingParts";
import { getPortfolio } from "@/lib/actions/vendor-portfolio";
import { toGallery } from "@/lib/portfolio";
import { PortfolioGallery } from "@/components/vendor/PortfolioGallery";
import { VendorOffer, type AddOn, type Package } from "@/components/vendor/Offer";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { SiteFooter } from "@/components/ui/SiteFooter";
import TalkToAgent from "@/components/vendor/TalkToAgent";
import GoogleRating from "@/components/vendor/GoogleRating";
import { ConnectedAccounts, KnotlyScore } from "@/components/vendor/KnotlyScore";
import type { ScoreParts } from "@/lib/knotly-score";
import { PLATFORMS } from "@/lib/social-links";
import { buttonClasses } from "@/components/ui/fields";

type Params = Promise<{ city: string; category: string; slug: string }>;

type Row = {
  id: string;
  business_name: string;
  category: string;
  bio: string | null;
  metro_slug: string | null;
  website: string | null;
  slug: string | null;
  service_radius_miles: number | null;
  published: boolean;
  /** Test vendor: renders for testing, never indexed (SEO pass 2). */
  is_test: boolean | null;
  metros: { name: string; state: string } | { name: string; state: string }[] | null;
  vendor_packages: Package[];
  vendor_addons: AddOn[];
  testimonials: { id: string; author_name: string; rating: number | null; body: string; verified: boolean; source: string | null }[];
  verified_at: string | null;
  /** False for a vendor based outside NC/SC who isn't Verified yet: reachable by link, not indexed. */
  launch_area_ok: boolean | null;
  verification_kind: "business" | "sole_prop" | null;
  founder_at: string | null;
  vendor_agent_settings: AgentRow | AgentRow[] | null;
  vendor_knowledge: { id: string }[];
};
// Cached for 24 hours; a vendor's own changes and new reviews refresh it right away
// (src/lib/vendor-public-refresh.ts). Pages are built on first visit, not at deploy.
export const revalidate = 86400;
export async function generateStaticParams() {
  return [];
}

type AgentRow = { agent_display_name: string | null; public_chat_enabled: boolean | null };

// One lookup per request, shared by the metadata and the page. Public vendors only: every
// published vendor (see lib/public-listing).
const getVendor = cache(async (slug: string) => {
  const { data } = await supabaseAdmin
    .from("vendors")
    .select(
      "id, business_name, category, bio, verified_at, founder_at, launch_area_ok, verification_kind, metro_slug, website, slug, service_radius_miles, published, is_test, metros(name, state), vendor_packages(id, name, description, price, inclusions, avatar_path, avatar_updated_at), vendor_addons(id, name, description, price), testimonials(id, author_name, rating, body, verified, source), vendor_agent_settings(agent_display_name, public_chat_enabled), vendor_knowledge(id)"
    )
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as Row;
  if (!isPublicVendor(row)) return null;
  const metro = Array.isArray(row.metros) ? row.metros[0] : row.metros;
  const agent = Array.isArray(row.vendor_agent_settings) ? row.vendor_agent_settings[0] : row.vendor_agent_settings;
  // "Talk to {agent}": on unless the vendor switched it off, and only with something to answer from.
  const chat =
    agent?.public_chat_enabled !== false && (row.vendor_packages.length > 0 || row.vendor_knowledge.length > 0)
      ? { agentName: agent?.agent_display_name?.trim() || null }
      : null;
  return { ...row, city: metro ?? null, chat };
});

// An old address for a vendor (vendor_slug_redirects, SEO pass 2): where it lives now, or null.
const movedTo = cache(async (oldPath: string) => {
  const { data } = await supabaseAdmin
    .from("vendor_slug_redirects")
    .select("vendors(slug, metro_slug, category, published)")
    .eq("old_path", oldPath)
    .maybeSingle();
  const raw = (data as { vendors: unknown } | null)?.vendors;
  const v = (Array.isArray(raw) ? raw[0] : raw) as { slug: string | null; metro_slug: string | null; category: string; published: boolean } | null;
  const path = v?.published ? vendorPath(v) : null;
  return path && path !== oldPath ? path : null;
});

// Knotly Score and the accounts Knotly confirmed (vendor-social-links-knotly-score-spec.md). Only the
// platform names leave the server, never the links; Google's rating loads separately in the browser.
const getTrust = cache(async (vendorId: string) => {
  const [{ data: score }, { data: links }] = await Promise.all([
    supabaseAdmin.from("vendor_scores").select("score, parts, review_count").eq("vendor_id", vendorId).maybeSingle(),
    supabaseAdmin.from("vendor_social_links").select("platform, status, url, place_id, label").eq("vendor_id", vendorId),
  ]);
  const rows = (links ?? []) as { platform: string; status: string; url: string | null; place_id: string | null; label: string | null }[];
  const order = PLATFORMS.map((p) => p.key as string);
  const confirmed = [...new Set(rows.filter((l) => l.status === "confirmed").map((l) => l.platform))].sort(
    (a, b) => order.indexOf(a) - order.indexOf(b)
  );
  return {
    score: (score?.score as number | undefined) ?? null,
    parts: (score?.parts as ScoreParts | undefined) ?? null,
    reviewCount: (score?.review_count as number | undefined) ?? 0,
    confirmed,
    hasGoogle: rows.some((l) => l.platform === "google"),
    // For structured data only (sameAs): confirmed profiles, Google as its stable place address.
    // These never become visible links on the page.
    sameAs: rows
      .filter((l) => l.status === "confirmed")
      .map((l) => (l.platform === "google" && l.place_id ? googleProfileUrl(l.place_id, l.label) : l.url))
      .filter((u): u is string => !!u),
  };
});

// The vendor's photos and videos, shared by the metadata (cover as the share image) and the page.
const getGallery = cache(async (v: { id: string; business_name: string; category: string }, place: string) =>
  // Absolute URLs: they go into Open Graph tags and JSON-LD.
  toGallery(await getPortfolio(supabaseAdmin, v.id), { business: v.business_name, kind: categoryLabel(v.category), place }, siteUrl())
);

type Vendor = NonNullable<Awaited<ReturnType<typeof getVendor>>>;

/** Can this page go in search? Real vendor, in the launch area, with a bio, a priced package and a photo. */
const indexable = (v: Vendor, photoCount: number) =>
  v.launch_area_ok !== false &&
  isIndexableVendor({
    is_test: v.is_test,
    bio_length: (v.bio ?? "").trim().length,
    package_count: v.vendor_packages.filter((p) => p.price > 0).length,
    photo_count: photoCount,
  });

function copy(v: Vendor, photoCount: number) {
  const kind = categoryLabel(v.category);
  const place = v.city ? `${v.city.name}, ${v.city.state}` : "the Carolinas";
  const prices = v.vendor_packages.map((p) => p.price);
  return {
    kind,
    place,
    title: vendorTitle(v.business_name, kind, place, SITE_NAME),
    description: vendorDescription({
      bio: v.bio,
      name: v.business_name,
      label: kind,
      place,
      fromPrice: prices.length ? Math.min(...prices) : null,
      photoCount,
      site: SITE_NAME,
    }),
  };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const v = await getVendor(slug);
  if (!v) return { title: "Vendor not found", robots: { index: false } };
  const place = v.city ? `${v.city.name}, ${v.city.state}` : "the Carolinas";
  const photos = (await getGallery(v, place)).photos;
  const c = copy(v, photos.length);
  const path = vendorPath(v);
  const url = path ? `${siteUrl()}${path}` : undefined;
  const cover = photos[0];
  const images = cover ? [{ url: cover.full, alt: cover.alt, width: cover.width ?? undefined, height: cover.height ?? undefined }] : undefined;
  return {
    title: c.title,
    description: c.description,
    // Out of search: test vendors, thin pages (no bio, priced package or photo; SEO pass 2) and
    // out-of-area vendors until Verified (phased-launch-spec.md §6a).
    ...(!indexable(v, photos.length) ? { robots: { index: false, follow: true } } : {}),
    alternates: url ? { canonical: url } : undefined,
    openGraph: { ...OG_BASE, title: c.title, description: c.description, url, images },
    twitter: { card: cover ? "summary_large_image" : "summary", title: c.title, description: c.description, images: cover ? [cover.full] : undefined },
  };
}

export default async function PublicVendorPage({ params }: { params: Params }) {
  const { city, category, slug } = await params;
  // An old address (e.g. a merged duplicate) goes to where the vendor lives now.
  const moved = await movedTo(`/wedding-vendors/${city}/${category}/${slug}`);
  if (moved) permanentRedirect(moved);
  const v = await getVendor(slug);
  const path = v && vendorPath(v);
  if (!v || !path) notFound();

  // One address per vendor: a wrong city or category in the URL goes to the right one.
  if (path !== `/wedding-vendors/${city}/${category}/${slug}`) permanentRedirect(path);

  const place = v.city ? `${v.city.name}, ${v.city.state}` : "the Carolinas";
  const gallery = await getGallery(v, place);
  const c = copy(v, gallery.photos.length);
  const url = `${siteUrl()}${path}`;
  const trust = await getTrust(v.id);
  // Phase 1: "Get notified when we open" to the waitlist; after release, sign up with this vendor's
  // city and type filled in.
  const cta = coupleCtaLink({ open: isPublicRelease(), metro: v.metro_slug, category: v.category, vendorId: v.id });
  const prices = v.vendor_packages.map((p) => p.price);
  const ld = vendorJsonLd({
    name: v.business_name,
    category: v.category,
    bio: v.bio,
    website: v.website,
    url,
    homeUrl: siteUrl(),
    siteName: SITE_NAME,
    images: gallery.photos.map((p) => p.full),
    cityUrl: v.metro_slug ? `${siteUrl()}${cityPath(v.metro_slug)}` : undefined,
    listingUrl: v.metro_slug ? `${siteUrl()}${listingPath(v.metro_slug, v.category)}` : undefined,
    listingName: listingNoun(v.category),
    sameAs: trust.sameAs,
    city: v.city,
    radiusMiles: v.service_radius_miles,
    packages: v.vendor_packages,
    reviews: v.testimonials.map((t) => ({ author: t.author_name, rating: t.rating, body: t.body, verified: t.verified })),
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      {/* Same left edge as the header (Container: max-w-7xl, px-4/6/8), so the page lines up with the
          Knotly logo. The content column stays max-w-4xl, left-aligned, so photos and text keep a
          comfortable size on wide screens. */}
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 sm:px-6 lg:px-8">
        <div className="max-w-4xl space-y-10">
        <Breadcrumbs
          items={[
            { name: "Home", href: "/" },
            ...(v.metro_slug && v.city
              ? [
                  { name: c.place, href: cityPath(v.metro_slug) },
                  { name: listingNoun(v.category), href: listingPath(v.metro_slug, v.category) },
                ]
              : []),
            { name: v.business_name },
          ]}
        />

        <header>
          <p className="text-xs font-semibold tracking-wide text-cyan-700 uppercase">
            Wedding {c.kind.toLowerCase()} · {c.place}
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{v.business_name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <KnotlyScore score={trust.score} parts={trust.parts} reviewCount={trust.reviewCount} />
            {v.verified_at && <VerifiedBadge kind={v.verification_kind ?? "business"} />}
            <FounderBadge founder={!!v.founder_at} />
          </div>
          <div className="mt-2 space-y-1">
            {trust.hasGoogle && <GoogleRating vendorId={v.id} />}
            <ConnectedAccounts platforms={trust.confirmed} />
          </div>
          {clientRating(v.testimonials).count > 0 && (
            <a href="#reviews" className="mt-2 inline-block hover:opacity-80">
              <RatingBadge {...clientRating(v.testimonials)} />
            </a>
          )}
          {v.bio && <p className="mt-4 text-lg whitespace-pre-line text-gray-700">{v.bio}</p>}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href={cta.href} className={buttonClasses("primary", "lg")}>
              {cta.label === "Get free estimates" ? "Get a free estimate" : cta.label}
            </Link>
            {/* Direct request with the couple's own terms (client-direct-request-spec.md); signed-in couples only. */}
            {isPublicRelease() && (
              <Link href={`/client/dashboard/request/${v.id}`} className={buttonClasses("outline", "lg")}>
                Request this vendor
              </Link>
            )}
            {v.chat && (
              <TalkToAgent
                vendorId={v.id}
                businessName={v.business_name}
                agentName={v.chat.agentName}
                categoryPlural={lowerNoun(listingNoun(v.category))}
                returnPath={path}
                estimateHref={cta.href}
                estimateLabel={cta.label === "Get free estimates" ? "Get a free estimate" : "Get notified"}
              />
            )}
            {/* No "Visit their website" link: couples contact vendors through Knotly (the chat or an
                estimate), so leads and the lead fee stay on the platform. The website is still used by
                the knowledge base and in structured data (sameAs). */}
          </div>
        </header>

        <PortfolioGallery photos={gallery.photos} videos={gallery.videos} name={v.business_name} />

        <section aria-labelledby="packages">
          <h2 id="packages" className="text-xl font-semibold tracking-tight">
            Packages and pricing
          </h2>
          {prices.length > 0 && (
            <p className="mt-1 text-sm text-gray-600">
              {c.kind} packages from ${Math.min(...prices).toLocaleString("en-US")}.
            </p>
          )}
          <div className="mt-4">
            <VendorOffer packages={v.vendor_packages} addOns={v.vendor_addons} business={v.business_name} empty="Packages are coming soon. Ask for an estimate." />
          </div>
        </section>

        <section aria-labelledby="area">
          <h2 id="area" className="text-xl font-semibold tracking-tight">
            Where they work
          </h2>
          <p className="mt-2 text-gray-700">
            {v.business_name} serves {c.place}
            {v.service_radius_miles ? ` and couples within about ${v.service_radius_miles} miles` : " and the surrounding area"}.
          </p>
          {v.metro_slug && (
            <p className="mt-2 text-sm">
              <Link href={listingPath(v.metro_slug, v.category)} className="text-cyan-700 hover:underline">
                See more {lowerNoun(listingNoun(v.category))} in {c.place}
              </Link>
            </p>
          )}
        </section>

        {v.testimonials.length > 0 && (
          <section aria-labelledby="reviews">
            <h2 id="reviews" className="text-xl font-semibold tracking-tight">
              Reviews
            </h2>
            <ul className="mt-4 space-y-4">
              {v.testimonials.slice(0, 10).map((t) => (
                <li key={t.id} className="border-l-2 border-gray-200 pl-4">
                  <blockquote className="text-gray-800">&ldquo;{t.body}&rdquo;</blockquote>
                  <p className="mt-1 text-sm text-gray-500">
                    {t.author_name}
                    {t.rating ? ` · ${t.rating} out of 5` : ""}
                    {` · ${reviewBadge(t)}`}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-2xl bg-cyan-50 p-6">
          <h2 className="text-lg font-semibold tracking-tight">Planning a wedding in {c.place}?</h2>
          <p className="mt-1 text-sm text-gray-700">
            Post your wedding once on {SITE_NAME}. Vendors who are free on your date and fit your budget send you estimates.
          </p>
          <Link href={cta.href} className={`${buttonClasses("primary", "lg")} mt-4`}>
            {cta.label}
          </Link>
        </section>
        </div>
      </main>
      <SiteFooter />
      {/* Room for the sticky "Get a free estimate / Talk to …" bar on phones. */}
      {v.chat && <div className="h-16 sm:hidden" aria-hidden />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(ld) }} />
    </div>
  );
}

/** Same rule as the listing cards: only reviews written by clients count toward the stars. */
function clientRating(ts: { rating: number | null; verified: boolean; source: string | null }[]) {
  const rated = ts.filter(
    (t) => t.rating && t.rating >= 1 && t.rating <= 5 && (t.verified || t.source === "knotly_client" || t.source === "email_request")
  );
  if (!rated.length) return { avg: null, count: 0 };
  return { avg: rated.reduce((s, t) => s + (t.rating ?? 0), 0) / rated.length, count: rated.length };
}
