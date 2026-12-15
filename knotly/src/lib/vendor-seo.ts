// src/lib/vendor-seo.ts — the public vendor page's address, search snippet and structured data.
// Pure functions, so they're easy to test.
import { CATEGORY_SLUGS, categoryLabel } from "@/lib/categories";

/** photo_editor -> photo-editor (hyphens read better in a URL). */
export const categoryParam = (slug: string) => slug.replace(/_/g, "-");

/** photo-editor -> photo_editor, or null if it isn't a real category. */
export function categoryFromParam(param: string) {
  const slug = param.replace(/-/g, "_");
  return (CATEGORY_SLUGS as readonly string[]).includes(slug) ? slug : null;
}

/** /wedding-vendors/charlotte-nc/photographer/golden-hour-photography-3f9a1c, or null if the vendor has no slug or city yet. */
export function vendorPath(v: { slug?: string | null; metro_slug?: string | null; category: string }) {
  if (!v.slug || !v.metro_slug) return null;
  return `/wedding-vendors/${v.metro_slug}/${categoryParam(v.category)}/${v.slug}`;
}

/** One-line text for a search result: whitespace tidied, cut at a word boundary. */
export function metaDescription(text: string | null | undefined, fallback: string, max = 155) {
  const clean = (text ?? "").replace(/\s+/g, " ").trim() || fallback;
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[\s,.;:–-]+$/, "")}…`;
}

/** "Photographer" -> "Wedding Photographer"; "Wedding Planner" stays as is. */
export const weddingKind = (label: string) => (/^wedding\b/i.test(label) ? label : `Wedding ${label}`);

/** "Wedding DJ" -> "wedding DJ": lower-case for mid-sentence use, keeping acronyms. */
const lowerKind = (label: string) =>
  weddingKind(label)
    .split(" ")
    .map((w) => (/[A-Z]{2}/.test(w) ? w : w.toLowerCase()))
    .join(" ");

/**
 * Search title: "{Business} | Wedding Photographer in Charlotte, NC", plus " | Knotly" when it
 * still fits in about 60 characters (Google cuts longer titles).
 */
export function vendorTitle(name: string, label: string, place: string, site: string, max = 60) {
  const title = `${name} | ${weddingKind(label)} in ${place}`;
  return title.length + site.length + 3 <= max ? `${title} | ${site}` : title;
}

/**
 * A bio's opening, for the search snippet: its first sentence or line (two when the first is very
 * short). Sentences that name the city are skipped, since the snippet already says where; many bios
 * open with "Wedding Photographers in Charlotte, NC - …", which would only repeat it.
 */
export function bioOpening(bio: string | null | undefined, city?: string | null) {
  const sentences = (bio ?? "")
    .split(/\n+/)
    .flatMap((line) => line.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/))
    .map((x) => x.trim())
    .filter(Boolean);
  if (!sentences.length) return "";
  const c = city?.trim().toLowerCase();
  const fresh = c ? sentences.filter((x) => !x.toLowerCase().includes(c)) : sentences;
  const pool = fresh.length ? fresh : sentences;
  const end = (x: string) => (/[.!?]$/.test(x) ? x : `${x}.`);
  const first = end(pool[0]);
  return first.length < 40 && pool[1] ? `${first} ${end(pool[1])}` : first;
}

/**
 * Search snippet for a vendor page, always the same shape so every result says what, where and how
 * much first: "{Name}: wedding {kind} in {City, ST}. Packages from $X, N photos. {bio opening}"
 * (SEO pass 2). Cut at 155 characters on a word boundary.
 */
export function vendorDescription(o: {
  bio: string | null | undefined;
  name: string;
  label: string;
  place: string;
  fromPrice?: number | null;
  photoCount?: number | null;
  site: string;
}) {
  const facts = [
    o.fromPrice ? `Packages from $${o.fromPrice.toLocaleString("en-US")}` : null,
    o.photoCount ? `${o.photoCount} photo${o.photoCount === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  const lead = `${o.name}: ${lowerKind(o.label)} in ${o.place}.${facts.length ? ` ${facts.join(", ")}.` : ""}`;
  const opening = bioOpening(o.bio, o.place.split(",")[0]);
  return metaDescription(opening ? `${lead} ${opening}` : `${lead} See packages, photos and reviews on ${o.site}.`, lead);
}

/**
 * A Google Business Profile as a stable address (for sameAs). Vendors pick their profile with the
 * place search, so we hold a place ID: Google's documented Maps URL for a place ID never changes,
 * unlike share.google / maps.app.goo.gl short links, which only redirect.
 */
export function googleProfileUrl(placeId: string, label?: string | null) {
  const q = new URLSearchParams({ api: "1", query: label?.trim() || "Google Business Profile", query_place_id: placeId });
  return `https://www.google.com/maps/search/?${q}`;
}

/** Ratings go into structured data only from this many client-verified reviews (the listing rule). */
export const MIN_MARKED_UP_REVIEWS = 3;

export type SeoVendor = {
  name: string;
  category: string;
  bio: string | null;
  website: string | null;
  url: string; // absolute URL of the public page
  homeUrl: string;
  siteName?: string;
  cityUrl?: string; // absolute URL of the city's listing page, e.g. /wedding-vendors/charlotte-nc
  listingUrl?: string; // absolute URL of the category + city listing page
  images?: string[]; // absolute URLs of portfolio photos, cover first
  /** Visible breadcrumb name of the listing page, e.g. "Wedding Photographers". */
  listingName?: string;
  /** Profiles on other sites that Knotly confirmed belong to this business (Google, Instagram…). */
  sameAs?: string[];
  city: { name: string; state: string } | null;
  radiusMiles: number | null;
  packages: { name: string; description?: string | null; price: number }[];
  reviews: { author: string; rating: number | null; body: string; verified: boolean }[];
};

/**
 * schema.org markup for search engines. Ratings and reviews are only included when clients
 * verified them, and only from MIN_MARKED_UP_REVIEWS of them: reviews a business writes about
 * itself must not be marked up.
 */
export function vendorJsonLd(v: SeoVendor) {
  const place = v.city ? `${v.city.name}, ${v.city.state}` : null;
  const verifiedAll = v.reviews.filter((r) => r.verified && r.rating);
  const verified = verifiedAll.length >= MIN_MARKED_UP_REVIEWS ? verifiedAll : [];
  const sameAs = [...new Set([v.website, ...(v.sameAs ?? [])].filter((u): u is string => !!u))];
  const prices = v.packages.map((p) => p.price);

  const business: Record<string, unknown> = {
    "@type": "LocalBusiness",
    "@id": `${v.url}#business`,
    name: v.name,
    url: v.url,
    description: metaDescription(v.bio, `${v.name} is a ${categoryLabel(v.category).toLowerCase()} for weddings.`, 500),
    ...(place && { areaServed: { "@type": "City", name: place } }),
    ...(v.city && {
      address: { "@type": "PostalAddress", addressLocality: v.city.name, addressRegion: v.city.state, addressCountry: "US" },
    }),
    ...(sameAs.length && { sameAs }),
    ...(v.images?.length && { image: v.images.slice(0, 10) }),
    ...(prices.length && {
      priceRange: Math.min(...prices) === Math.max(...prices) ? `$${Math.min(...prices)}` : `$${Math.min(...prices)}-$${Math.max(...prices)}`,
    }),
    ...(v.packages.length && {
      makesOffer: v.packages.map((p) => ({
        "@type": "Offer",
        name: p.name,
        ...(p.description && { description: p.description }),
        price: p.price,
        priceCurrency: "USD",
        itemOffered: { "@type": "Service", name: `${p.name} (${categoryLabel(v.category).toLowerCase()})`, serviceType: weddingKind(categoryLabel(v.category)) },
      })),
    }),
    ...(verified.length && {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: Math.round((verified.reduce((s, r) => s + (r.rating ?? 0), 0) / verified.length) * 10) / 10,
        reviewCount: verified.length,
        bestRating: 5,
        worstRating: 1,
      },
      review: verified.map((r) => ({
        "@type": "Review",
        author: { "@type": "Person", name: r.author },
        reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
        reviewBody: r.body,
      })),
    }),
  };

  const crumbs = [
    { name: "Home", url: v.homeUrl },
    ...(v.cityUrl && place ? [{ name: place, url: v.cityUrl }] : []),
    // Same words as the visible breadcrumb ("Wedding Photographers in Charlotte, NC").
    { name: `${v.listingName ?? categoryLabel(v.category)}${place ? ` in ${place}` : ""}`, url: v.listingUrl ?? v.url },
    { name: v.name, url: v.url },
  ];
  const breadcrumbs = {
    "@type": "BreadcrumbList",
    "@id": `${v.url}#breadcrumbs`,
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })),
  };
  // The page itself, tied to the business it's about and to the site it belongs to.
  const page = {
    "@type": "ProfilePage",
    "@id": `${v.url}#page`,
    url: v.url,
    name: `${v.name}, ${lowerKind(categoryLabel(v.category))}${place ? ` in ${place}` : ""}`,
    inLanguage: "en-US",
    isPartOf: { "@id": `${v.homeUrl}/#website` },
    mainEntity: { "@id": `${v.url}#business` },
    breadcrumb: { "@id": `${v.url}#breadcrumbs` },
    ...(v.images?.length && { primaryImageOfPage: { "@type": "ImageObject", url: v.images[0] } }),
  };

  return { "@context": "https://schema.org", "@graph": [business, breadcrumbs, page, websiteNode(v.homeUrl, v.siteName ?? "Knotly")] };
}

/** JSON for a <script type="application/ld+json">: "<" is escaped so text can't close the tag early. */
export const jsonLdString = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

/** The site as a whole (one @id everywhere, so search engines join the pages to one site). */
export function websiteNode(homeUrl: string, name: string) {
  return { "@type": "WebSite", "@id": `${homeUrl}/#website`, url: `${homeUrl}/`, name, inLanguage: "en-US", publisher: { "@id": `${homeUrl}/#organization` } };
}

export type OrganizationExtras = {
  description?: string;
  /** Knotly's own profiles elsewhere (Google Business Profile first). */
  sameAs?: readonly string[];
  /** Must match the Google Business Profile exactly. */
  address?: { locality: string; region: string; country: string };
  /** State names, e.g. ["North Carolina", "South Carolina"]. */
  areaServed?: readonly string[];
  /** The registered business behind the brand, and the name it trades under (e.g. "X dba Knotly"). */
  legalName?: string;
  alternateName?: string;
};

/** Knotly itself, for the home page. */
export function organizationNode(homeUrl: string, name: string, logoUrl: string, x: OrganizationExtras = {}) {
  return {
    "@type": "Organization",
    "@id": `${homeUrl}/#organization`,
    name,
    url: `${homeUrl}/`,
    logo: { "@type": "ImageObject", url: logoUrl },
    ...(x.legalName && { legalName: x.legalName }),
    ...(x.alternateName && { alternateName: x.alternateName }),
    ...(x.description && { description: x.description }),
    ...(x.sameAs?.length && { sameAs: [...x.sameAs] }),
    ...(x.address && {
      address: { "@type": "PostalAddress", addressLocality: x.address.locality, addressRegion: x.address.region, addressCountry: x.address.country },
    }),
    ...(x.areaServed?.length && { areaServed: x.areaServed.map((n) => ({ "@type": "State", name: n })) }),
  };
}
