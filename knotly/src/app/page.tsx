// src/app/page.tsx — home: a short front door for both sides of the marketplace. One shared line on
// what Knotly is, then two equal doors (couples, vendors); each side goes deeper on its own page
// (/for-couples, /for-vendors). Kept to about 200 words, no price lists.
// Story IDs (HP-*) are in docs/specs/home-page-spec.md.
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import HeroPicture from "@/components/home/HeroPicture";
import { KNOTLY_ADDRESS, KNOTLY_SOCIAL_URLS, OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { jsonLdString, organizationNode, websiteNode } from "@/lib/vendor-seo";
import { isPublicRelease } from "@/lib/release";
import { AudienceDoors } from "@/components/home/AudienceDoors";
import { CheckList, Eyebrow, SectionHeading, StepCards } from "@/components/marketing/Marketing";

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

// One loop that shows both sides, so each side sees the other is there.
const STEPS = [
  { tag: "Couple", title: "Post your wedding", body: "Date, city, guests and budget." },
  { tag: "Vendor", title: "Get the lead", body: "Only vendors free on the date who fit." },
  { tag: "Vendor", title: "Send a price", body: "Your assistant drafts it, you approve." },
  { tag: "Couple", title: "Compare and book", body: "All in one inbox." },
];

const SIDES = [
  {
    title: "For couples",
    items: ["Free prices from vendors who fit", "Budget, guests and messages in one place", "Look for the Verified by Knotly badge"],
    link: { href: "/for-couples", label: "More for couples" },
  },
  {
    title: "For vendors",
    items: ["Leads that fit your date, area and prices", "An assistant drafts replies, you approve", "A free public page on Google"],
    link: { href: "/for-vendors", label: "More for vendors" },
  },
];

export default function Home() {
  // HP-8.1 Phase 1 (phased-launch-spec.md): vendors join now; couples get the waitlist. Read per render
  // (the page revalidates hourly, and a flag change ships with a redeploy anyway).
  const couplesOpen = isPublicRelease();
  const coupleCta = couplesOpen ? { href: "/signup", label: "Post your wedding, free" } : { href: "/coming-soon", label: "Join the waitlist" };

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        {/* HP-1 Hero, HP-2 doors: one shared line, then two equal doors */}
        <section className="relative overflow-hidden py-12 sm:py-20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem] bg-gradient-to-b from-cyan-50/70 to-transparent"
          />
          <Container>
            <div className="mx-auto max-w-3xl text-center">
              <Eyebrow className="bg-white">Charlotte &amp; the Carolinas</Eyebrow>
              <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-6xl sm:leading-[1.05]">
                Knotly matches couples with wedding vendors <span className="text-cyan-600">who are free on their date.</span>
              </h1>
            </div>
            <div className="mx-auto mt-10 max-w-5xl">
              <AudienceDoors couplesOpen={couplesOpen} coupleCta={coupleCta} />
            </div>
          </Container>
        </section>

        {/* HP-3 How it works: both sides in one loop, with the picture beside it */}
        <section id="how" className="scroll-mt-8 border-t border-gray-100 bg-gray-50 py-16">
          <Container>
            <SectionHeading title="How Knotly works" className="mb-8" />
            <div className="grid items-center gap-10 lg:grid-cols-5">
              <div className="lg:col-span-3">
                <StepCards steps={STEPS} cols={2} />
              </div>
              <div className="mx-auto w-full max-w-md lg:col-span-2">
                <HeroPicture />
              </div>
            </div>
          </Container>
        </section>

        {/* HP-4 What each side gets, equal weight */}
        <section className="py-16">
          <Container>
            <div className="grid gap-4 md:grid-cols-2">
              {SIDES.map((side) => (
                <div key={side.title} className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200/70 sm:p-8">
                  <h2 className="font-display text-2xl font-bold tracking-tight text-gray-900">{side.title}</h2>
                  <CheckList className="mt-5" items={side.items} />
                  <Link href={side.link.href} className="mt-6 inline-block text-sm font-semibold text-cyan-700 hover:underline">
                    {side.link.label} →
                  </Link>
                </div>
              ))}
            </div>
          </Container>
        </section>

        {/* HP-5 Final call to action, both sides */}
        <section className="pb-20">
          <Container>
            <div className="mx-auto max-w-3xl rounded-3xl bg-cyan-700 px-6 py-12 text-center text-white">
              <h2 className="font-display text-3xl font-bold tracking-tight">Ready when you are</h2>
              <p className="mt-3 text-cyan-50">It takes a few minutes, and it&apos;s free.</p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Button href={coupleCta.href} color="white" size="lg">
                  {coupleCta.label}
                </Button>
                <Button href="/signup?role=vendor" color="white" size="lg">
                  Join as a vendor, free
                </Button>
              </div>
            </div>
          </Container>
        </section>
      </main>
      <SiteFooter />
      {/* HP-6.2 Who runs the site, so search engines tie every Knotly page to one site and organization. */}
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
