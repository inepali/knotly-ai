// src/app/page.tsx — home: what Knotly does for couples and vendors, kept to one simple scroll.
// Add-on names and prices come from addon_catalog (refreshed hourly), so they never go stale.
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import HeroShowcase from "@/components/home/HeroShowcase";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { formatUsd, type CatalogItem } from "@/lib/addons";
import { KNOTLY_ADDRESS, KNOTLY_SOCIAL_URLS, OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { jsonLdString, organizationNode, websiteNode } from "@/lib/vendor-seo";
import { isPublicRelease } from "@/lib/release";

export const revalidate = 3600;

// Search wording first ("wedding vendors" + the place), brand last: "Knotly" alone is shared with
// unrelated businesses, so the brand is always tied to "wedding" (SEO pass 2).
const TITLE = `Wedding Vendors in Charlotte & the Carolinas | ${SITE_NAME}`;
const DESCRIPTION =
  "Post your wedding once and get free estimates from Charlotte and Carolinas photographers, DJs, florists and more who are free on your date. Vendors join free.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: siteUrl() },
  openGraph: { ...OG_BASE, url: siteUrl(), title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const STEPS = [
  { title: "Post your wedding once", body: "Date, city, guest count, budget, and the vendors you need. No calls, no forms on ten different sites." },
  { title: "Get estimates from vendors who fit", body: "Only vendors who are free on your date and fit your budget reply. Up to 5 per category, and you can ask for more." },
  { title: "Compare, message and book", body: "Open the estimates you like, message vendors in one inbox, and keep your budget up to date as you book." },
];

const FREE = ["Our Wedding details", "Vendor estimates", "Messages with every vendor", "Budget", "Guest list"];

async function loadAddons(): Promise<CatalogItem[]> {
  try {
    const { data } = await supabaseAdmin.from("addon_catalog").select("*").eq("active", true).order("sort");
    return (data ?? []) as CatalogItem[];
  } catch {
    return [];
  }
}

export default async function Home() {
  const catalog = await loadAddons();
  const addons = catalog.filter((c) => c.kind === "one_time");
  const bundles = catalog.filter((c) => c.kind === "bundle");
  // Phase 1 (phased-launch-spec.md): vendors join now; couples get the waitlist. Read per render
  // (the page revalidates hourly, and a flag change ships with a redeploy anyway).
  const couplesOpen = isPublicRelease();
  const price = addons[0] && addons.every((a) => a.price_cents === addons[0].price_cents) ? formatUsd(addons[0].price_cents) : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1">
        {/* Hero: pitch on the left, feature slider on the right (stacked on phones) */}
        <section className="relative overflow-hidden py-16 sm:py-24">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem] bg-gradient-to-b from-cyan-50/70 to-transparent"
          />
          <Container>
            <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
              <div className="text-center lg:text-left">
                <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm font-semibold text-cyan-700 shadow-sm ring-1 ring-cyan-100">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-cyan-500" />
                  Free for couples · Charlotte &amp; the Carolinas
                </p>
                <h1 className="mt-5 text-4xl font-medium tracking-tight text-gray-900 sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]">
                  Post your wedding once. <span className="text-cyan-600">Let the right vendors come to you.</span>
                </h1>
                <p className="mt-6 text-lg text-gray-600">
                  Vendors who are free on your day and fit your budget send you estimates. Then plan the rest (guests,
                  website, RSVPs) in the same place.
                </p>
                {!couplesOpen && (
                  <p className="mt-6 rounded-xl bg-white px-4 py-3 text-sm text-gray-700 shadow-sm ring-1 ring-cyan-100">
                    <strong>Opening soon for couples.</strong> Carolinas wedding vendors can set up their free page now.
                  </p>
                )}
                <div className="mt-8 flex flex-wrap justify-center gap-4 lg:justify-start">
                  {couplesOpen ? (
                    <Button href="/signup" color="cyan">
                      Post your wedding, free
                    </Button>
                  ) : (
                    <>
                      <Button href="/for-vendors" color="cyan">
                        Join as a vendor, free
                      </Button>
                      <Button href="/coming-soon" variant="outline">
                        Couples: join the waitlist
                      </Button>
                    </>
                  )}
                  <Button href="/wedding-vendors" variant="outline">
                    Browse vendors
                  </Button>
                </div>
                <p className="mt-6 text-sm text-gray-600">
                  <Link href="/for-vendors" className="font-medium text-cyan-700 hover:underline">
                    Wedding vendors: get leads that fit your date, area and prices →
                  </Link>
                </p>
                <ul className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-gray-600 lg:justify-start">
                  {["No calls or cold emails", "Only vendors free on your date", "Budget, guests & RSVPs built in"].map((t) => (
                    <li key={t} className="flex items-center gap-1.5">
                      <span aria-hidden="true" className="text-cyan-600">✓</span>
                      {t}
                    </li>
                  ))}
                </ul>
                <p className="mt-6 text-sm text-gray-500">
                  Already have an account?{" "}
                  <Link href="/signin" className="text-cyan-700 underline">
                    Sign in
                  </Link>
                </p>
              </div>
              <div className="mx-auto w-full max-w-md lg:max-w-none">
                <HeroShowcase />
              </div>
            </div>
          </Container>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-8 border-t border-gray-100 bg-gray-50 py-20">
          <Container>
            <h2 className="text-center text-3xl font-medium tracking-tight text-gray-900">How it works</h2>
            <ol className="mx-auto mt-12 grid max-w-5xl gap-8 sm:grid-cols-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-100">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-cyan-500 text-sm font-semibold text-white">{i + 1}</span>
                  <h3 className="mt-4 text-lg font-semibold text-gray-900">{s.title}</h3>
                  <p className="mt-2 text-sm text-gray-600">{s.body}</p>
                </li>
              ))}
            </ol>
          </Container>
        </section>

        {/* Planning tools */}
        <section id="planning" className="scroll-mt-8 py-20">
          <Container>
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-3xl font-medium tracking-tight text-gray-900">Plan the rest, all in one place</h2>
              <p className="mt-4 text-gray-600">
                The basics are free. Add only what you need{price ? `, ${price} each,` : ""} paid once per wedding. No
                subscription.
              </p>
            </div>
            <div className="mx-auto mt-12 grid max-w-5xl gap-6 lg:grid-cols-3">
              <div className="rounded-2xl p-6 ring-1 ring-gray-200">
                <h3 className="text-lg font-semibold text-gray-900">Always free</h3>
                <ul className="mt-4 space-y-2 text-sm text-gray-700">
                  {FREE.map((f) => (
                    <li key={f} className="flex gap-2">
                      <span aria-hidden="true" className="text-cyan-600">✓</span>
                      {f}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl p-6 ring-1 ring-gray-200 lg:col-span-2">
                <h3 className="text-lg font-semibold text-gray-900">Add-ons</h3>
                {addons.length > 0 ? (
                  <ul className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                    {addons.map((a) => (
                      <li key={a.key}>
                        <p className="font-medium text-gray-900">
                          {a.name}
                          {!price && <span className="ml-2 font-normal text-gray-500">{formatUsd(a.price_cents)}</span>}
                        </p>
                        <p className="text-gray-600">{a.blurb}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-gray-600">Wedding website, RSVP, gift registry, invitations, seating chart, guest photo sharing and a thank-you tracker.</p>
                )}
                {bundles.length > 0 && (
                  <p className="mt-6 text-sm text-gray-600">
                    Or save with a bundle: {bundles.map((b) => `${b.name} ${formatUsd(b.price_cents)}`).join(" · ")}.
                  </p>
                )}
              </div>
            </div>
          </Container>
        </section>

        {/* Vendors */}
        <section id="vendors" className="scroll-mt-8 border-t border-gray-100 bg-gray-50 py-20">
          <Container>
            <div className="mx-auto grid max-w-5xl items-center gap-10 lg:grid-cols-2">
              <div>
                <h2 className="text-3xl font-medium tracking-tight text-gray-900">For wedding vendors</h2>
                <p className="mt-4 text-gray-600">
                  Get couples who already match your date, area and prices. Your Knotly agent answers them the way you
                  would, using your packages and rules, and brings you in when it matters.
                </p>
                <div className="mt-8">
                  <Button href="/for-vendors" color="gray">
                    How Knotly works for vendors
                  </Button>
                </div>
              </div>
              <ul className="space-y-4 text-sm text-gray-700">
                {[
                  ["Leads that fit", "Only couples whose date is free on your calendar and whose budget fits your packages."],
                  ["An agent that works like you", "Replies, sends estimates and follows up, and asks you before anything outside your rules."],
                  ["Free to join, pay per lead", "Free signup and a free public page that shows up on Google. Pay $1 only when a couple opens your estimate, with $10 of credit to start."],
                ].map(([t, b]) => (
                  <li key={t} className="rounded-xl bg-white p-4 ring-1 ring-gray-100">
                    <p className="font-semibold text-gray-900">{t}</p>
                    <p className="mt-1">{b}</p>
                  </li>
                ))}
              </ul>
            </div>
          </Container>
        </section>

        {/* Final call to action */}
        <section className="py-20">
          <Container>
            <div className="mx-auto max-w-2xl rounded-3xl bg-cyan-500 px-6 py-12 text-center text-white">
              <h2 className="text-3xl font-medium tracking-tight">Ready when you are</h2>
              <p className="mt-3 text-cyan-50">It takes a few minutes, and it&apos;s free.</p>
              <div className="mt-8">
                <Button href="/signup" color="white">
                  Post your wedding
                </Button>
              </div>
            </div>
          </Container>
        </section>
      </main>
      <SiteFooter />
      {/* Who runs the site, so search engines tie every Knotly page to one site and organization. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdString({
            "@context": "https://schema.org",
            "@graph": [
              websiteNode(siteUrl(), SITE_NAME),
              organizationNode(siteUrl(), SITE_NAME, `${siteUrl()}/apple-icon.png`, {
                description: "Knotly is a wedding vendor marketplace for Charlotte and the Carolinas: couples post their wedding once and vendors who fit send estimates.",
                sameAs: KNOTLY_SOCIAL_URLS,
                address: KNOTLY_ADDRESS,
                areaServed: ["North Carolina", "South Carolina"],
              }),
            ],
          }),
        }}
      />
    </div>
  );
}
