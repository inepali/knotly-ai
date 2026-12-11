// src/app/for-couples/page.tsx — the public page for couples, the twin of /for-vendors. The home page
// is a short front door for both sides; this is where couples go deeper: how it works, the planning
// tools and what add-ons cost. Add-on names and prices come from addon_catalog (refreshed hourly).
import type { Metadata } from "next";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import HeroPicture from "@/components/home/HeroPicture";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { formatUsd, type CatalogItem } from "@/lib/addons";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { isPublicRelease } from "@/lib/release";
import { BigNumber, DarkBand, Eyebrow, FaqList, IconCard, SectionHeading, StepCards, type IconName } from "@/components/marketing/Marketing";

export const revalidate = 3600;

const TITLE = `Plan Your Wedding in Charlotte & the Carolinas | ${SITE_NAME}`;
const DESCRIPTION =
  "Post your wedding once and get free prices from photographers, DJs, florists and more who are free on your date. Budget, guests and messages in one place.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: `${siteUrl()}/for-couples` },
  openGraph: { ...OG_BASE, url: `${siteUrl()}/for-couples`, title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const STEPS = [
  { title: "Post your wedding", body: "Date, city, guests, budget and the vendors you need. Once." },
  { title: "Get prices", body: "Only vendors free on your date who fit your budget. Up to 5 per category." },
  { title: "Compare and book", body: "Message vendors in one inbox and keep your budget up to date." },
];

const TOOLS: { icon: IconName; title: string; body: string }[] = [
  { icon: "chat", title: "Messages", body: "Every vendor in one inbox." },
  { icon: "chart", title: "Budget", body: "Booked and left, by category." },
  { icon: "guests", title: "Guest list", body: "Replies and plus-ones." },
  { icon: "inbox", title: "Estimates", body: "Compare side by side." },
];

// Only facts the app already states; nothing about prices here (those come from the catalog below).
const FAQ = [
  { q: "Is Knotly free for couples?", a: "Yes. Posting your wedding, getting prices and the basic planning tools are free. Add-ons like a wedding website are optional and paid once per wedding." },
  { q: "How many vendors will contact me?", a: "Up to 5 per category, and only vendors who are free on your date and fit your budget." },
  { q: "What does the Verified by Knotly badge mean?", a: "We confirm the business, hear from a past client and talk with the owner before a vendor gets it." },
  { q: "Do I pay vendors through Knotly?", a: "No. You book and pay your vendors directly. Knotly never handles payments between couples and vendors." },
];

async function loadAddons(): Promise<CatalogItem[]> {
  try {
    const { data } = await supabaseAdmin.from("addon_catalog").select("*").eq("active", true).order("sort");
    return (data ?? []) as CatalogItem[];
  } catch {
    return [];
  }
}

export default async function ForCouplesPage() {
  const catalog = await loadAddons();
  const addons = catalog.filter((c) => c.kind === "one_time");
  const bundles = catalog.filter((c) => c.kind === "bundle");
  const price = addons[0] && addons.every((a) => a.price_cents === addons[0].price_cents) ? formatUsd(addons[0].price_cents) : null;
  // Phase 1 (phased-launch-spec.md): couples get the waitlist until the public release.
  const couplesOpen = isPublicRelease();
  const coupleCta = couplesOpen ? { href: "/signup", label: "Post your wedding, free" } : { href: "/coming-soon", label: "Join the waitlist" };

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden py-12 sm:py-20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem] bg-gradient-to-b from-cyan-50/70 to-transparent"
          />
          <Container>
            <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
              <div>
                <Eyebrow className="bg-white">{couplesOpen ? "Free for couples" : "Opening soon for couples"}</Eyebrow>
                <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-6xl sm:leading-[1.05]">
                  Find your wedding vendors <span className="text-cyan-600">without calling around.</span>
                </h1>
                <p className="mt-5 max-w-xl text-lg text-gray-600">Tell us your date and budget once. Vendors who are free send you prices.</p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <Button href={coupleCta.href} color="cyan" size="lg">
                    {coupleCta.label}
                  </Button>
                  <Button href="/wedding-vendors" variant="outline" size="lg">
                    Browse vendors
                  </Button>
                </div>
              </div>
              <div className="mx-auto w-full max-w-md">
                <HeroPicture />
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
            <IconCard className="mt-4" icon="shield" title="Look for the Verified by Knotly badge" body={FAQ[2].a} />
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

            <div className="mt-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200/70">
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

        {/* FAQ */}
        <section className="pb-16">
          <Container>
            <SectionHeading id="faq" title="Questions couples ask" className="mb-6" />
            <FaqList items={FAQ} />
          </Container>
        </section>

        {/* Final call to action */}
        <section className="pb-20">
          <Container>
            <DarkBand eyebrow="Free for couples" title="Post your wedding once. Let the right vendors come to you.">
              <Button href={coupleCta.href} color="white" size="lg">
                {coupleCta.label}
              </Button>
            </DarkBand>
          </Container>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
