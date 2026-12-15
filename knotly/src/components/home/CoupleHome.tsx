// src/components/home/CoupleHome.tsx — the couple home: what Knotly does for couples, one simple scroll.
// Served at "/" after public release and at /for-couples before it (proxy.ts serves /for-vendors at "/"
// until then). Vendor pitch, CTAs and the promo banner live on /for-vendors. Add-on names and prices
// come from addon_catalog (refreshed hourly), so they never go stale.
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import HeroShowcase from "@/components/home/HeroShowcase";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { formatUsd, type CatalogItem } from "@/lib/addons";
import { KNOTLY_ADDRESS, KNOTLY_SOCIAL_URLS, SITE_NAME, siteUrl } from "@/lib/site";
import { jsonLdString, organizationNode, websiteNode } from "@/lib/vendor-seo";
import { isPublicRelease } from "@/lib/release";
import { LEGAL } from "@/lib/legal";
import { BigNumber, CheckList, Eyebrow, IconCard, SectionHeading, StepCards, type IconName } from "@/components/marketing/Marketing";

const STEPS = [
  { title: "Post your wedding", body: "Date, city, guests, budget and the vendors you need. Once." },
  { title: "Get estimates", body: "Only vendors free on your date who fit your budget. Up to 5 per category." },
  { title: "Compare and book", body: "Message vendors in one inbox and keep your budget up to date." },
];

const TOOLS: { icon: IconName; title: string; body: string }[] = [
  { icon: "chat", title: "Messages", body: "Every vendor in one inbox." },
  { icon: "chart", title: "Budget", body: "Booked and left, by category." },
  { icon: "guests", title: "Guest list", body: "Replies and plus-ones." },
  { icon: "inbox", title: "Estimates", body: "Compare side by side." },
];

async function loadAddons(): Promise<CatalogItem[]> {
  try {
    const { data } = await supabaseAdmin.from("addon_catalog").select("*").eq("active", true).order("sort");
    return (data ?? []) as CatalogItem[];
  } catch {
    return [];
  }
}

export default async function CoupleHome() {
  const catalog = await loadAddons();
  const addons = catalog.filter((c) => c.kind === "one_time");
  const bundles = catalog.filter((c) => c.kind === "bundle");
  // Phase 1 (phased-launch-spec.md): couples get the waitlist. Read per render (the page revalidates
  // hourly, and a flag change ships with a redeploy anyway).
  const couplesOpen = isPublicRelease();
  const price = addons[0] && addons.every((a) => a.price_cents === addons[0].price_cents) ? formatUsd(addons[0].price_cents) : null;
  const coupleCta = couplesOpen ? { href: "/signup", label: "Post your wedding, free" } : { href: "/coming-soon", label: "Couples: join the waitlist" };

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader audience="couples" />
      <main id="main" className="flex-1">
        {/* Hero: pitch on the left, feature slider on the right (stacked on phones) */}
        <section className="relative overflow-hidden py-12 sm:py-20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem] bg-gradient-to-b from-cyan-50/70 to-transparent"
          />
          <Container>
            <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
              <div>
                <Eyebrow className="bg-white">Free for couples · Charlotte &amp; the Carolinas</Eyebrow>
                <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-6xl sm:leading-[1.05]">
                  Post your wedding once. <span className="text-cyan-600">The right vendors come to you.</span>
                </h1>
                <p className="mt-5 max-w-xl text-lg text-gray-600">Only vendors free on your date who fit your budget send estimates.</p>
                {!couplesOpen && (
                  <p className="mt-5 inline-block rounded-xl bg-white px-4 py-2.5 text-sm text-gray-700 shadow-sm ring-1 ring-cyan-100">
                    <strong>Opening soon for couples.</strong> Join the waitlist and we&apos;ll email you when it opens.
                  </p>
                )}
                <div className="mt-7 flex flex-wrap gap-3">
                  <Button href={coupleCta.href} color="cyan" size="lg">
                    {coupleCta.label}
                  </Button>
                  {/* The directory only makes sense once couples can use it; until then it stays off this page. */}
                  {couplesOpen && (
                    <Button href="/wedding-vendors" variant="outline" size="lg">
                      Browse vendors
                    </Button>
                  )}
                </div>
                <CheckList className="mt-7" items={["No calls or cold emails", "Only vendors free on your date", "Budget, guests & RSVPs built in"]} />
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
        <section id="how" className="scroll-mt-8 border-t border-gray-100 bg-gray-50 py-16">
          <Container>
            <SectionHeading title="How it works" className="mb-8" />
            <StepCards steps={STEPS} />
            {/* Accurate on purpose: verification is optional for NC/SC vendors, so we point to the badge
                rather than claiming every vendor is verified (vendor-referrals-verification-spec.md). */}
            <IconCard
              className="mt-4"
              icon="shield"
              title="Look for the Verified by Knotly badge"
              body="We confirm the business, hear from a past client and talk with the owner before a vendor gets it."
            />
            <Button href={coupleCta.href} color="cyan" size="lg" className="mt-8 w-full sm:w-auto">
              {coupleCta.label}
            </Button>
          </Container>
        </section>

        {/* Planning tools */}
        <section id="planning" className="scroll-mt-8 py-16">
          <Container>
            <SectionHeading title="Plan it all in one place" lead="The basics are free. Add only what you need." className="mb-8" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {TOOLS.map((t) => (
                <IconCard key={t.title} icon={t.icon} title={t.title} body={t.body} />
              ))}
            </div>

            <div id="pricing" className="mt-4 scroll-mt-8 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200/70">
              {price ? (
                <BigNumber value={price} label="per add-on, paid once per wedding. No subscription." size="md" />
              ) : (
                <h3 className="font-display text-xl font-bold text-gray-900">Add-ons, paid once per wedding</h3>
              )}
              {addons.length > 0 ? (
                <ul className="mt-5 flex flex-wrap gap-2">
                  {addons.map((a) => (
                    <li key={a.key} title={a.blurb ?? undefined} className="rounded-full bg-gray-50 px-3 py-1.5 text-sm font-medium text-gray-800 ring-1 ring-gray-200">
                      {a.name}
                      {!price && <span className="ml-1.5 font-normal text-gray-500">{formatUsd(a.price_cents)}</span>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-gray-600">Wedding website, RSVP, gift registry, invitations, seating chart, guest photo sharing and a thank-you tracker.</p>
              )}
              {bundles.length > 0 && (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  {bundles.map((b, i) => (
                    <div key={b.key} className={i === bundles.length - 1 ? "rounded-xl p-4 ring-2 ring-cyan-700" : "rounded-xl p-4 ring-1 ring-gray-200"}>
                      <p className="text-sm text-gray-600">{b.name}</p>
                      <p className="font-display text-2xl font-extrabold text-gray-900">{formatUsd(b.price_cents)}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Container>
        </section>

        {/* Questions live on /faq (faq-page-spec.md); this page only links there. */}
        <section aria-label="Questions" className="pb-12">
          <Container>
            <p className="text-center text-base text-gray-700">
              Questions?{" "}
              <Link href="/faq#couples" className="font-semibold text-cyan-700 underline-offset-4 hover:underline">
                Read the couple FAQ →
              </Link>
            </p>
          </Container>
        </section>

        {/* Final call to action */}
        <section className="pb-20">
          <Container>
            <div className="mx-auto max-w-2xl rounded-3xl bg-cyan-700 px-6 py-12 text-center text-white">
              <h2 className="font-display text-3xl font-bold tracking-tight">Ready when you are</h2>
              <p className="mt-3 text-cyan-50">It takes a few minutes, and it&apos;s free.</p>
              <div className="mt-8">
                <Button href={coupleCta.href} color="white" size="lg">
                  {coupleCta.label}
                </Button>
              </div>
            </div>
          </Container>
        </section>
      </main>
      <SiteFooter audience="couples" />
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
                legalName: LEGAL.legalName,
                alternateName: LEGAL.company,
              }),
            ],
          }),
        }}
      />
    </div>
  );
}
