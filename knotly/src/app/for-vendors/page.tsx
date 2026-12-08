// src/app/for-vendors/page.tsx — the public page for wedding vendors (SEO pass 2). In Phase 1 Knotly
// is signing up vendors, so this is the page that should rank for what vendors search ("wedding
// leads Charlotte", "free wedding vendor listing"). Every price comes from pricing_config (Admin →
// Pricing), so the page never disagrees with what a vendor is charged.
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { jsonLdString, websiteNode } from "@/lib/vendor-seo";
import { REFERRAL_CREDIT_CENTS } from "@/lib/referrals";
import { vendorLandingFaq, vendorLandingJsonLd, type VendorPricing } from "@/lib/vendor-landing";

export const revalidate = 3600; // prices change rarely; an hour old is fine

const TITLE = `Free Wedding Vendor Listing & Leads in Charlotte | ${SITE_NAME}`;
const DESCRIPTION =
  "Join Knotly free. Get a public page on Google and wedding leads that match your date, area and prices. Pay only when a couple opens your estimate.";
const SIGNUP = "/signup?role=vendor";

/** The default (all-metro) prices, or null if they can't be read: the page then says "a small fee". */
async function loadPricing(): Promise<VendorPricing | null> {
  try {
    const { data } = await supabaseAdmin
      .from("pricing_config")
      .select("lead_fee_cents, reload_step_cents, reload_below_cents, signup_credit_cents, sms_free_monthly, website_assistant_cents, website_assistant_trial_days")
      .is("metro_slug", null)
      .maybeSingle();
    return (data as VendorPricing | null) ?? null;
  } catch {
    return null;
  }
}

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: `${siteUrl()}/for-vendors` },
  openGraph: { ...OG_BASE, url: `${siteUrl()}/for-vendors`, title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const usd = (cents: number) => (cents % 100 ? `$${(cents / 100).toFixed(2)}` : `$${cents / 100}`);

export default async function ForVendorsPage() {
  const p = await loadPricing();
  const fee = p ? usd(p.lead_fee_cents) : null;
  const faq = vendorLandingFaq(p, REFERRAL_CREDIT_CENTS);
  const base = siteUrl();

  const features: [string, string][] = [
    [
      "Leads that fit, nothing else",
      "Couples post their date, venue, guest count and budget once. You only see weddings where you're free that day and your packages fit the budget. A lead outside your service area is flagged, and passing on it is free.",
    ],
    [
      "A free public page that shows up on Google",
      "Your packages and starting prices, portfolio photos and video, service area and client reviews on one page, listed with other wedding vendors in your city.",
    ],
    [
      "An assistant that answers like you",
      "Your Knotly agent replies to couples from your packages, rules and FAQs, drafts estimates for you to approve, follows up, and brings you in for anything outside your rules.",
    ],
    [
      "Pay per real lead, not for visibility",
      fee
        ? `No subscription. Sending an estimate is free; you pay ${fee} only when a couple opens it. Leads that turn out to be spam are credited back.`
        : "No subscription. Sending an estimate is free; you pay a small fee only when a couple opens it. Leads that turn out to be spam are credited back.",
    ],
  ];

  const ld = vendorLandingJsonLd({ base, url: `${base}/for-vendors`, title: TITLE, description: DESCRIPTION });

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1">
        <section className="py-16 sm:py-20">
          <Container>
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-sm font-semibold text-cyan-700">For wedding vendors · Charlotte &amp; the Carolinas</p>
              <h1 className="mt-3 text-4xl font-medium tracking-tight text-gray-900 sm:text-5xl">
                Wedding leads in Charlotte and the Carolinas, free to join
              </h1>
              <p className="mt-6 text-lg text-gray-600">
                {SITE_NAME} sends you couples whose date, area and budget already match you. Set up your page and packages
                once{p?.signup_credit_cents ? `, and start with ${usd(p.signup_credit_cents)} of free credit` : ""}.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-4">
                <Button href={SIGNUP} color="cyan">
                  Join as a vendor, free
                </Button>
                <Button href="/wedding-vendors" variant="outline">
                  See vendor pages
                </Button>
              </div>
            </div>
          </Container>
        </section>

        <section aria-labelledby="why" className="border-t border-gray-100 bg-gray-50 py-16">
          <Container>
            <h2 id="why" className="text-center text-3xl font-medium tracking-tight text-gray-900">
              How {SITE_NAME} works for vendors
            </h2>
            <ul className="mx-auto mt-10 grid max-w-5xl gap-6 sm:grid-cols-2">
              {features.map(([t, b]) => (
                <li key={t} className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-100">
                  <h3 className="text-lg font-semibold text-gray-900">{t}</h3>
                  <p className="mt-2 text-sm text-gray-600">{b}</p>
                </li>
              ))}
            </ul>
          </Container>
        </section>

        <section aria-labelledby="steps" className="py-16">
          <Container>
            <div className="mx-auto max-w-3xl">
              <h2 id="steps" className="text-2xl font-medium tracking-tight text-gray-900">
                Getting started takes an afternoon
              </h2>
              <ol className="mt-6 list-decimal space-y-3 pl-5 text-gray-700">
                <li>Sign up and add your business: category, home city and how far you travel.</li>
                <li>Add your packages with prices, a few portfolio photos and your availability.</li>
                <li>Tell your assistant your rules and common answers, so it replies the way you would.</li>
                <li>Get leads that fit. Review and send estimates; you pay only when a couple opens one.</li>
              </ol>
              <h2 className="mt-12 text-2xl font-medium tracking-tight text-gray-900">Pricing</h2>
              <ul className="mt-4 space-y-2 text-gray-700">
                <li>Joining, your public page and sending estimates: free.</li>
                <li>{fee ? `${fee} when a couple opens your estimate, from a prepaid balance.` : "A small fee when a couple opens your estimate, from a prepaid balance."}</li>
                {p && (
                  <li>
                    Top up in {usd(p.reload_step_cents)} steps when your balance runs low. No subscription, no contract.
                  </li>
                )}
                {p?.website_assistant_cents ? (
                  <li>
                    Optional: put your assistant on your own website for {usd(p.website_assistant_cents)}/month
                    {p.website_assistant_trial_days ? `, with a ${p.website_assistant_trial_days}-day free trial` : ""}.
                  </li>
                ) : null}
              </ul>
              <p className="mt-4 text-sm text-gray-600">
                Get Verified to show a verified badge on your page, and refer other vendors to earn credit.
              </p>
            </div>
          </Container>
        </section>

        <section aria-labelledby="faq" className="border-t border-gray-100 bg-gray-50 py-16">
          <Container>
            <div className="mx-auto max-w-3xl">
              <h2 id="faq" className="text-2xl font-medium tracking-tight text-gray-900">
                Questions vendors ask
              </h2>
              <dl className="mt-6 space-y-6">
                {faq.map((f) => (
                  <div key={f.q}>
                    <dt className="font-medium text-gray-900">{f.q}</dt>
                    <dd className="mt-1 text-gray-700">{f.a}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </Container>
        </section>

        <section className="py-16">
          <Container>
            <div className="mx-auto max-w-2xl rounded-3xl bg-cyan-500 px-6 py-12 text-center text-white">
              <h2 className="text-3xl font-medium tracking-tight">Be one of the first vendors couples see</h2>
              <p className="mt-3 text-cyan-50">Free to join. Set up your page today.</p>
              <div className="mt-8">
                <Button href={SIGNUP} color="white">
                  Join as a vendor
                </Button>
              </div>
              <p className="mt-6 text-sm text-cyan-50">
                Already on {SITE_NAME}?{" "}
                <Link href="/signin" className="underline">
                  Sign in
                </Link>
              </p>
            </div>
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
