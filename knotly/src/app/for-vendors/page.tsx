// src/app/for-vendors/page.tsx — the public page for wedding vendors (SEO pass 2). In Phase 1 Knotly
// is signing up vendors, so this is the page that should rank for what vendors search ("wedding
// leads Charlotte", "free wedding vendor listing"). Every price comes from pricing_config (Admin →
// Pricing), so the page never disagrees with what a vendor is charged. It also carries the Admin →
// Homepage promos banner, and while PUBLIC_RELEASE is off proxy.ts serves this page at "/".
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { loadVendorPricing, usd } from "@/lib/vendor-pricing";
import { BigNumber, CheckList, DarkBand, Eyebrow, IconCard, SectionHeading, StepTimeline, Icon, type IconName } from "@/components/marketing/Marketing";
import { LeadCostEstimator } from "@/components/marketing/LeadCostEstimator";
import { VendorLeadPreview } from "@/components/marketing/VendorLeadPreview";
import HomePromos from "@/components/home/HomePromos";
import { loadHomeBlocks } from "@/lib/home-promos";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { jsonLdString, websiteNode } from "@/lib/vendor-seo";
import { vendorLandingJsonLd, vendorLandingUrl } from "@/lib/vendor-landing";

export const revalidate = 3600; // prices change rarely; an hour old is fine

const TITLE = `Free Wedding Vendor Listing & Leads in Charlotte | ${SITE_NAME}`;
const DESCRIPTION =
  "Join Knotly free. Get a public page on Google and wedding leads that match your date, area and prices. Pay only when a couple opens your estimate.";
const SIGNUP = "/signup?role=vendor";
// "/" before public release (proxy.ts serves this page there), /for-vendors after.
const PAGE_URL = vendorLandingUrl(siteUrl());

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: PAGE_URL },
  openGraph: { ...OG_BASE, url: PAGE_URL, title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const STEPS = [
  { title: "Add your business", body: "Category, home city and how far you travel." },
  { title: "Show your work", body: "Packages with prices, a few photos and your availability." },
  { title: "Train your assistant", body: "Your rules and common answers, so it replies like you." },
  { title: "Send estimates", body: "Review leads that fit and send. Pay only when one is opened." },
];

export default async function ForVendorsPage() {
  const [p, promos] = await Promise.all([loadVendorPricing(), loadHomeBlocks(supabaseAdmin)]);
  const fee = p ? usd(p.lead_fee_cents) : null;
  const base = siteUrl();

  const features: { icon: IconName; title: string; body: string }[] = [
    { icon: "inbox", title: "Leads that fit", body: "Matched on date, service area and budget. Passing on a lead is free." },
    { icon: "pin", title: "A free public page", body: "Packages, photos, service area and reviews. Shows up on Google." },
    { icon: "chat", title: "Your assistant", body: "Replies like you and drafts estimates for you to approve." },
    { icon: "dollar", title: "Pay per lead", body: "No subscription. Sending estimates is free." },
  ];

  const checks = [
    "Your public page and sending estimates are free",
    "No subscription, no contract",
    "Leads that turn out to be spam are credited back",
    ...(p ? [`Prepaid: add ${usd(p.reload_step_cents)} at a time when your balance runs low`] : []),
  ];

  const ld = vendorLandingJsonLd({ base, url: PAGE_URL, title: TITLE, description: DESCRIPTION });

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        {/* Announcements, promotions and specials from Admin → Homepage promos (home-promos-spec.md).
            Nothing renders when none is live. Saving a promo revalidates this page. */}
        {promos.length > 0 && (
          <Container>
            <HomePromos blocks={promos} />
          </Container>
        )}
        {/* Hero: pitch on the left, lead preview on the right (stacked on phones) */}
        <section className="py-12 sm:py-20">
          <Container>
            <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
              <div>
                <Eyebrow>Now open to vendors in NC and SC</Eyebrow>
                <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-6xl sm:leading-[1.05]">
                  Wedding leads in Charlotte and the Carolinas, free to join
                </h1>
                <p className="mt-5 max-w-xl text-lg text-gray-600">
                  Couples whose date, area and budget already match you.
                  {p?.signup_credit_cents ? (
                    <>
                      {" "}Start with <strong className="text-gray-900">{usd(p.signup_credit_cents)} of free credit</strong>.
                    </>
                  ) : null}
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Button href={SIGNUP} color="cyan" size="lg">
                    Join as a vendor, free
                  </Button>
                  <Button href="#pricing" variant="outline" size="lg">
                    See pricing
                  </Button>
                </div>
              </div>
              <div className="mx-auto w-full max-w-md lg:max-w-none">
                <VendorLeadPreview leadFee={fee} />
              </div>
            </div>
          </Container>
        </section>

        {/* What you get */}
        <section aria-labelledby="why" className="pb-16">
          <Container>
            <h2 id="why" className="sr-only">
              How {SITE_NAME} works for vendors
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {features.map((f) => (
                <IconCard key={f.title} icon={f.icon} title={f.title} body={f.body} />
              ))}
            </div>
          </Container>
        </section>

        {/* Steps + pricing side by side on desktop */}
        <section className="border-t border-gray-100 bg-gray-50 py-16">
          <Container>
            <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
              <div>
                <SectionHeading id="steps" title="Getting started takes an afternoon" lead="Set it up once. Then get leads that fit." />
                <div className="mt-8">
                  <StepTimeline steps={STEPS} />
                </div>
                <Button href={SIGNUP} color="cyan" size="lg" className="mt-2 w-full sm:w-auto">
                  Join as a vendor, free
                </Button>
              </div>

              <div id="pricing" className="scroll-mt-8">
                <SectionHeading id="pricing-h" title="Pricing" />
                <div className="mt-6 space-y-5 rounded-3xl bg-white p-6 shadow-lg shadow-gray-900/5 ring-1 ring-gray-200/70">
                  <span className="inline-flex rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-800">Free to join</span>
                  <BigNumber value={fee ?? "Small fee"} label="only when a couple opens your estimate" />
                  <CheckList items={checks} />
                  {p && p.lead_fee_cents > 0 && <LeadCostEstimator feeCents={p.lead_fee_cents} reloadStepCents={p.reload_step_cents} />}
                  <Button href={SIGNUP} color="cyan" size="lg" className="w-full">
                    Join as a vendor, free
                  </Button>
                </div>

                {p?.website_assistant_cents ? (
                  <div className="mt-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-200/70">
                    <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">Optional add-on</p>
                    <div className="mt-2 flex items-start justify-between gap-4">
                      <h3 className="font-display text-base font-bold text-gray-900">Your assistant on your own website</h3>
                      <p className="font-display text-base font-bold whitespace-nowrap text-gray-900">
                        {usd(p.website_assistant_cents)}
                        <span className="text-sm font-medium text-gray-500">/mo</span>
                      </p>
                    </div>
                    <p className="mt-1 text-sm text-gray-600">
                      Answers couples on your site the same way it does on {SITE_NAME}
                      {p.website_assistant_trial_days ? `. ${p.website_assistant_trial_days}-day free trial.` : "."}
                    </p>
                  </div>
                ) : null}

                <ul className="mt-4 divide-y divide-gray-100 rounded-2xl bg-white shadow-sm ring-1 ring-gray-200/70">
                  {[
                    { icon: "shield" as const, t: "Get verified", d: "Show a verified badge on your page" },
                    { icon: "gift" as const, t: "Refer a vendor", d: "Earn credit toward your balance" },
                  ].map((r) => (
                    <li key={r.t} className="flex items-center gap-4 px-5 py-4">
                      <span className="flex size-9 flex-none items-center justify-center rounded-lg bg-cyan-50 text-cyan-600">
                        <Icon name={r.icon} />
                      </span>
                      <div>
                        <p className="text-[0.9375rem] font-semibold text-gray-900">{r.t}</p>
                        <p className="text-sm text-gray-600">{r.d}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Container>
        </section>

        {/* Questions live on /faq (faq-page-spec.md); this page only links there. */}
        <section aria-label="Questions" className="py-12">
          <Container>
            <p className="text-center text-base text-gray-700">
              Questions?{" "}
              <Link href="/faq#vendors" className="font-semibold text-cyan-700 underline-offset-4 hover:underline">
                Read the vendor FAQ →
              </Link>
            </p>
          </Container>
        </section>

        {/* Closing call to action */}
        <section className="pb-20">
          <Container>
            <DarkBand eyebrow="Free to join" title="Be one of the first vendors couples see">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                <Button href={SIGNUP} color="white" size="lg">
                  Join as a vendor
                </Button>
                <p className="text-sm text-gray-300">
                  Already on {SITE_NAME}?{" "}
                  <Link href="/signin" className="text-cyan-300 underline">
                    Sign in
                  </Link>
                </p>
              </div>
            </DarkBand>
          </Container>
        </section>
      </main>
      <SiteFooter />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString({ ...ld, "@graph": [...ld["@graph"], websiteNode(base, SITE_NAME)] }) }}
      />
    </div>
  );
}
