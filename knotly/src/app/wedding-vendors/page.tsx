// src/app/wedding-vendors/page.tsx — every city we list vendors in, with links to each city page
// and its busiest vendor types (so search engines reach the category pages from here too).
import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { VENDOR_CATEGORIES } from "@/lib/categories";
import { jsonLdString } from "@/lib/vendor-seo";
import { coupleCtaLink, cityPath, countByCategory, listingJsonLd, listingNoun, listingPath, lowerNoun, placeName } from "@/lib/listing";
import { activeCities, listedVendors } from "@/lib/public-listing";
import { Breadcrumbs } from "@/components/listing/ListingParts";
import { isPublicRelease } from "@/lib/release";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { Button } from "@/components/ui/Button";
import { BigNumber, CheckList, DarkBand, Icon, SectionHeading, StepCards } from "@/components/marketing/Marketing";

// Cached for 24 hours; vendor changes refresh it (src/lib/vendor-public-refresh.ts).
export const revalidate = 86400;

const TITLE = "Wedding Vendors in the Carolinas";
const ORDER = VENDOR_CATEGORIES.map((c) => c.slug);
const GROUPS = [...new Set(VENDOR_CATEGORIES.map((c) => c.group))];

const STEPS = [
  { title: "Post your wedding", body: "Date, city or venue, guests, budget and the vendors you need. Once." },
  { title: "Get estimates", body: "Only vendors free on your date who travel to you and fit your budget." },
  { title: "Compare and message", body: "Packages, portfolios and reviews side by side. Free for couples." },
];

// Cities that have vendors (most vendors first), each with its vendor types by count.
const load = cache(async () => {
  const [cities, all] = await Promise.all([activeCities(), listedVendors(null)]);
  const on = new Set(cities.map((c) => c.slug));
  const rows = all.filter((r) => on.has(r.listing_metro));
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
  return { list, description, vendors };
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
  const { list, description, vendors } = await load();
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

  const cta = coupleCtaLink({ open: isPublicRelease() });

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      {/* Same left edge as the header (Container: max-w-7xl, px-4/6/8), so the page lines up with the
          Knotly logo, like the vendor pages. */}
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pb-20 sm:px-6 lg:px-8">
        <div className="space-y-14">
          <div className="space-y-6">
            <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Wedding vendors" }]} />
            <header className="max-w-3xl">
              <h1 className="font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-5xl">{TITLE}</h1>
              <p className="mt-4 text-lg text-gray-600">{description}</p>
            </header>
            <div className="grid max-w-xl grid-cols-3 gap-3">
              {[
                [String(vendors), vendors === 1 ? "vendor" : "vendors"],
                [String(list.length), list.length === 1 ? "city" : "cities"],
                ["NC · SC", "covered"],
              ].map(([v, l]) => (
                <div key={l} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-200/70">
                  <p className="font-display text-2xl font-extrabold text-gray-900">{v}</p>
                  <p className="text-sm text-gray-600">{l}</p>
                </div>
              ))}
            </div>
            <Button href={cta.href} color="cyan" size="lg">
              {cta.label} →
            </Button>
          </div>

          <section aria-labelledby="cities">
            <SectionHeading id="cities" title="Browse by city" className="mb-6" />
            {list.length === 0 ? (
              <p className="text-gray-700">We&apos;re adding vendors now. Post your wedding and we&apos;ll send it to vendors as they join.</p>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.map(({ city, total, categories }) => (
                  <li key={city.slug} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-200/70">
                    <div className="flex items-center gap-3">
                      <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-gray-900 text-white">
                        <Icon name="pin" />
                      </span>
                      <div className="flex-1">
                        <h3 className="font-display text-lg font-bold text-gray-900">
                          <Link href={cityPath(city.slug)} className="hover:text-cyan-700">
                            Wedding vendors in {placeName(city)}
                          </Link>
                        </h3>
                        <p className="text-sm text-gray-600">{total === 1 ? "1 vendor" : `${total} vendors`}</p>
                      </div>
                    </div>
                    {categories.length > 0 && (
                      <ul className="mt-4 space-y-2">
                        {categories.slice(0, 5).map((c) => (
                          <li key={c.category}>
                            <Link
                              href={listingPath(city.slug, c.category)}
                              className="flex min-h-11 items-center justify-between rounded-xl bg-gray-50 px-4 text-[0.9375rem] font-medium text-gray-900 hover:bg-cyan-50 hover:text-cyan-800"
                            >
                              {listingNoun(c.category)}
                              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-gray-700 ring-1 ring-gray-200">{c.count}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 max-w-3xl text-sm text-gray-600">
              We started in Charlotte and are adding vendors across North and South Carolina. Vendors set how far they
              travel, so a vendor based in one city can send you an estimate for a wedding in another.
            </p>
          </section>

          <section aria-labelledby="how">
            <SectionHeading id="how" title={`How ${SITE_NAME} works for couples`} className="mb-6" />
            <StepCards steps={STEPS} />
          </section>

          {/* Copy that doesn't change with the vendor count, so this page says something useful even
              while cities are still filling up (SEO pass 2), now as cards instead of paragraphs. */}
          <section aria-labelledby="about" className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-5 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200/70">
              <h2 id="about" className="text-xs font-semibold tracking-widest text-cyan-700 uppercase">
                What it costs couples
              </h2>
              <BigNumber value="$0" label="to post your wedding and get estimates" />
              <CheckList
                items={[
                  "Up to five estimates per vendor type, more on request",
                  "No contact forms on a dozen vendor websites",
                  "Vendors pay a small fee only when you open their estimate",
                  "Nobody pays to be shown first. The order changes every day.",
                ]}
              />
              <Button href={cta.href} color="cyan" size="lg" className="w-full">
                {cta.label}
              </Button>
            </div>
            <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200/70">
              <h2 className="font-display text-xl font-bold text-gray-900">Every kind of wedding vendor</h2>
              <p className="mt-1 text-[0.9375rem] text-gray-600">Each page shows packages, portfolio, service area and client reviews.</p>
              <ul className="mt-5 flex flex-wrap gap-2">
                {GROUPS.map((g) => (
                  <li key={g} className="flex min-h-10 items-center gap-2 rounded-full bg-gray-50 px-3.5 text-sm font-medium text-gray-800 ring-1 ring-gray-200">
                    <span aria-hidden="true" className="size-2 rounded-full bg-cyan-500" />
                    {g}
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-gray-600">
                Photographers, videographers, DJs and bands, florists, caterers and bakers, venues, planners and day-of
                coordinators, hair and makeup, officiants, rentals and transportation.
              </p>
            </div>
          </section>

          <DarkBand eyebrow="Are you a wedding vendor?" title={`Get wedding leads on ${SITE_NAME}, free to join.`}>
            <Button href="/for-vendors" color="white" size="lg">
              How it works for vendors →
            </Button>
          </DarkBand>
        </div>
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(ld) }} />
    </div>
  );
}
