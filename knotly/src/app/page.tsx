// src/app/page.tsx — home: what Knotly does, for couples first, in one short scroll.
// Kept deliberately short (about 200 words): one idea per section, no price lists (those live on
// their own pages), vendors get one strip that links to /for-vendors.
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
import { DarkBand, Eyebrow, Icon, IconCard, SectionHeading, StepCards, type IconName } from "@/components/marketing/Marketing";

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
  { title: "Post your wedding", body: "Date, city, guests and budget." },
  { title: "Vendors send prices", body: "Only ones free on your date." },
  { title: "Compare and book", body: "All in one inbox." },
];

const TOOLS: { icon: IconName; title: string; body: string }[] = [
  { icon: "chat", title: "Messages", body: "Every vendor in one inbox." },
  { icon: "chart", title: "Budget", body: "Booked and left, by category." },
  { icon: "guests", title: "Guest list", body: "Replies and plus-ones." },
  { icon: "inbox", title: "Estimates", body: "Compare side by side." },
];

export default function Home() {
  // Phase 1 (phased-launch-spec.md): vendors join now; couples get the waitlist. Read per render
  // (the page revalidates hourly, and a flag change ships with a redeploy anyway).
  const couplesOpen = isPublicRelease();
  const coupleCta = couplesOpen ? { href: "/signup", label: "Post your wedding, free" } : { href: "/coming-soon", label: "Join the waitlist" };

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        {/* Hero: the idea in one sentence on the left, the same idea as a picture on the right */}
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
                  Tell us about your wedding. <span className="text-cyan-600">Vendors who are free send you prices.</span>
                </h1>
                <p className="mt-5 max-w-xl text-lg text-gray-600">Find photographers, DJs, florists and more, without calling around.</p>
                <div className="mt-7 flex flex-wrap gap-3">
                  <Button href={coupleCta.href} color="cyan" size="lg">
                    {coupleCta.label}
                  </Button>
                  <Button href="/wedding-vendors" variant="outline" size="lg">
                    Browse vendors
                  </Button>
                </div>
                <p className="mt-6 text-sm text-gray-600">
                  Wedding vendor?{" "}
                  <Link href="/for-vendors" className="font-semibold text-cyan-700 underline">
                    Join free →
                  </Link>
                </p>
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
            <p className="mt-6 flex items-center gap-2 text-sm text-gray-600">
              <Icon name="shield" className="text-cyan-700" />
              Look for the <strong className="font-semibold text-gray-900">Verified by Knotly</strong> badge.
            </p>
          </Container>
        </section>

        {/* Planning tools */}
        <section id="planning" className="scroll-mt-8 py-16">
          <Container>
            <SectionHeading
              title="Plan it all in one place"
              lead="The basics are free. Add a wedding website, RSVPs and more when you need them."
              className="mb-8"
            />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {TOOLS.map((t) => (
                <IconCard key={t.title} icon={t.icon} title={t.title} body={t.body} />
              ))}
            </div>
          </Container>
        </section>

        {/* Vendors: one strip, the details live on /for-vendors */}
        <section id="vendors" className="scroll-mt-8 pb-16">
          <Container>
            <DarkBand eyebrow="For wedding vendors" title="Get leads that fit your date and prices.">
              <Button href="/for-vendors" color="white" size="lg">
                How it works for vendors →
              </Button>
            </DarkBand>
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
