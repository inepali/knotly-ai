// src/app/wedding-vendors/page.tsx — every city we list vendors in, with links to each city page
// and its busiest vendor types (so search engines reach the category pages from here too).
import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { VENDOR_CATEGORIES } from "@/lib/categories";
import { jsonLdString } from "@/lib/vendor-seo";
import { coupleCtaLink, cityPath, countByCategory, listingJsonLd, listingNoun, listingPath, lowerNoun, placeName } from "@/lib/listing";
import { allCities, listedVendors } from "@/lib/public-listing";
import { Breadcrumbs } from "@/components/listing/ListingParts";
import { isPublicRelease } from "@/lib/release";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { SiteFooter } from "@/components/ui/SiteFooter";

export const dynamic = "force-dynamic";

const TITLE = "Wedding Vendors in the Carolinas";
const ORDER = VENDOR_CATEGORIES.map((c) => c.slug);

// Cities that have vendors (most vendors first), each with its vendor types by count.
const load = cache(async () => {
  const [cities, rows] = await Promise.all([allCities(), listedVendors(null)]);
  const list = cities
    .map((city) => {
      const here = rows.filter((r) => r.listing_metro === city.slug);
      const total = new Set(here.map((r) => r.vendor_id)).size;
      const categories = countByCategory(here, ORDER).sort((a, b) => b.count - a.count);
      return { city, total, categories };
    })
    .filter((c) => c.total > 0)
    .sort((a, b) => b.total - a.total || a.city.name.localeCompare(b.city.name));
  const vendors = new Set(rows.map((r) => r.vendor_id)).size;
  const kinds = countByCategory(rows, ORDER)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((c) => lowerNoun(listingNoun(c.category)).replace(/^wedding /, ""));
  const description =
    vendors > 0
      ? `Browse ${vendors} wedding vendors in ${list.length} ${list.length === 1 ? "city" : "cities"} across North and South Carolina${
          kinds.length ? `, including ${kinds.join(", ")}` : ""
        }. Post your wedding once and get free estimates.`
      : `Browse wedding vendors by city on ${SITE_NAME}, then post your wedding once and get free estimates.`;
  return { list, description };
});

export async function generateMetadata(): Promise<Metadata> {
  const { description } = await load();
  const url = `${siteUrl()}/wedding-vendors`;
  return {
    title: `${TITLE} | ${SITE_NAME}`,
    description,
    alternates: { canonical: url },
    openGraph: { ...OG_BASE, title: TITLE, description, url },
    twitter: { card: "summary", title: TITLE, description },
  };
}

export default async function WeddingVendorsIndex() {
  const { list, description } = await load();
  const base = siteUrl();
  const url = `${base}/wedding-vendors`;
  const ld = listingJsonLd({
    crumbs: [
      { name: "Home", url: base },
      { name: "Wedding vendors", url },
    ],
    name: TITLE,
    url,
    items: list.map((c) => ({ name: `Wedding vendors in ${placeName(c.city)}`, url: `${base}${cityPath(c.city.slug)}` })),
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      {/* Same left edge as the header (Container: max-w-7xl, px-4/6/8), so the page lines up with the
          Knotly logo, like the vendor pages. The content column stays max-w-4xl, left-aligned. */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 sm:px-6 lg:px-8">
        <div className="max-w-4xl space-y-10">
        <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Wedding vendors" }]} />
        <header>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{TITLE}</h1>
          <p className="mt-4 text-lg text-gray-700">{description}</p>
        </header>

        <section aria-labelledby="cities">
          <h2 id="cities" className="text-xl font-semibold tracking-tight">
            Browse by city
          </h2>
          {list.length === 0 ? (
            <p className="mt-3 text-gray-700">We&apos;re adding vendors now. Post your wedding and we&apos;ll send it to vendors as they join.</p>
          ) : (
            <ul className="mt-4 grid gap-4 sm:grid-cols-2">
              {list.map(({ city, total, categories }) => (
                <li key={city.slug} className="rounded-xl border border-gray-200 p-4">
                  <h3 className="font-semibold">
                    <Link href={cityPath(city.slug)} className="hover:text-cyan-700 hover:underline">
                      Wedding vendors in {placeName(city)}
                    </Link>
                  </h3>
                  <p className="text-sm text-gray-500">{total === 1 ? "1 vendor" : `${total} vendors`}</p>
                  {categories.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      {categories.slice(0, 5).map((c) => (
                        <li key={c.category}>
                          <Link href={listingPath(city.slug, c.category)} className="text-cyan-700 hover:underline">
                            {listingNoun(c.category)}
                          </Link>{" "}
                          <span className="text-gray-500">({c.count})</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="how" className="rounded-2xl bg-cyan-50 p-6">
          <h2 id="how" className="text-lg font-semibold tracking-tight">
            How {SITE_NAME} works for couples
          </h2>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-gray-700">
            <li>Post your wedding once: your date, city, guest count, budget and the vendors you need.</li>
            <li>Vendors who are free on your date and fit your budget send you estimates, up to 5 per vendor type.</li>
            <li>Compare packages, portfolios and reviews, then message the ones you like. It&apos;s free for couples.</li>
          </ol>
          <Link
            href={coupleCtaLink({ open: isPublicRelease() }).href}
            className="mt-5 inline-flex rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-cyan-600"
          >
            {coupleCtaLink({ open: isPublicRelease() }).label} →
          </Link>
        </section>

        {/* Copy that doesn't change with the vendor count, so this page says something useful even
            while cities are still filling up (SEO pass 2). */}
        <section aria-labelledby="about" className="space-y-4 text-gray-700">
          <h2 id="about" className="text-xl font-semibold tracking-tight text-gray-900">
            Finding wedding vendors in Charlotte and the Carolinas
          </h2>
          <p>
            {SITE_NAME} is a wedding vendor marketplace for North and South Carolina, starting in Charlotte. Instead of
            filling in the same contact form on a dozen vendor websites, you describe your wedding once: the date, the
            city or venue, how many guests, your budget and the kinds of vendors you still need. Vendors who are free on
            that date, who travel to your venue and whose packages fit your budget send you an estimate. Vendors who are
            booked, too far away or out of your price range don&apos;t contact you at all.
          </p>
          <h3 className="pt-2 font-semibold text-gray-900">What it costs couples</h3>
          <p>
            Posting your wedding and getting estimates is free. You get up to five estimates per vendor type, and you
            can ask for more. Vendors pay a small fee only when you open their estimate, so nobody pays to be shown to
            you first, and the order vendors appear in on these pages changes every day.
          </p>
          <h3 className="pt-2 font-semibold text-gray-900">Every kind of wedding vendor</h3>
          <p>
            Browse wedding photographers, videographers, DJs and bands, florists, caterers and bakers, venues, planners
            and day-of coordinators, hair stylists and makeup artists, officiants, rentals and transportation. Each
            vendor page shows real packages with starting prices, portfolio photos and video, the area they serve, and
            reviews written by their clients.
          </p>
          <h3 className="pt-2 font-semibold text-gray-900">Cities we cover</h3>
          <p>
            We started in Charlotte and are adding vendors across North and South Carolina. Vendors set how far they
            travel, so a vendor based in one city can send you an estimate for a wedding in another. The cities above
            are the ones with vendors on {SITE_NAME} today.
          </p>
          <p>
            Are you a wedding vendor?{" "}
            <Link href="/for-vendors" className="font-medium text-cyan-700 hover:underline">
              Get wedding leads on {SITE_NAME}, free to join
            </Link>
            .
          </p>
        </section>
        </div>
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(ld) }} />
    </div>
  );
}
