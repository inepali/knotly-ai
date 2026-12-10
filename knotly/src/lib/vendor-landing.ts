// src/lib/vendor-landing.ts — copy and structured data for /for-vendors (SEO pass 2).
// Pure functions, so they're easy to test. Prices come in from pricing_config; when they can't be
// read the copy says "a small fee" rather than guessing a number.
import { SITE_NAME } from "@/lib/site";

export type VendorPricing = {
  lead_fee_cents: number;
  reload_step_cents: number;
  reload_below_cents: number;
  signup_credit_cents: number;
  sms_free_monthly: number;
  website_assistant_cents: number;
  website_assistant_trial_days: number;
  /** Referral reward (Admin → Pricing). Missing before the dynamic-pricing migration. */
  referral_credit_cents?: number;
};

const usd = (cents: number) => (cents % 100 ? `$${(cents / 100).toFixed(2)}` : `$${cents / 100}`);

/** Questions vendors search for, answered with the live prices. Plain HTML on the page (no FAQPage markup). */
export function vendorLandingFaq(p: VendorPricing | null, referralCents?: number) {
  const fee = p ? usd(p.lead_fee_cents) : "a small fee";
  return [
    {
      q: `Is ${SITE_NAME} free for wedding vendors?`,
      a: `Yes. Joining, your public vendor page and sending estimates are free. You pay ${fee} only when a couple opens your estimate${
        p?.signup_credit_cents ? `, and new vendors start with ${usd(p.signup_credit_cents)} of credit` : ""
      }.`,
    },
    {
      q: "How do I get wedding leads in Charlotte?",
      a: `Set up your business, packages and service area on ${SITE_NAME}. When a couple in your area posts a wedding on a date you're free, with a budget your packages fit, you get the lead and can send an estimate.`,
    },
    {
      q: "Do I have to answer every couple myself?",
      a: "No. Your assistant replies from your packages, rules and FAQs and drafts estimates for you to approve. It asks you before anything outside your rules, and you can take over any conversation.",
    },
    {
      q: "What if a lead is spam or outside my area?",
      a: "Leads that turn out to be spam are credited back. Leads outside your coverage area are flagged before you spend anything, and passing on them is free.",
    },
    {
      q: "Is there a contract or subscription?",
      a: `No. You keep a prepaid balance${p ? ` and top it up in ${usd(p.reload_step_cents)} steps` : ""} when it runs low. Nothing renews unless you add an optional extra.`,
    },
    ...(referralCents
      ? [
          {
            q: "Can I refer other vendors?",
            a: `Yes. When a vendor you refer is fully set up and verified, you both get ${usd(referralCents)} of credit.`,
          },
        ]
      : []),
  ];
}

/** WebPage + BreadcrumbList + the service Knotly offers vendors, tied to the Organization on the home page. */
export function vendorLandingJsonLd(o: { base: string; url: string; title: string; description: string }) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": `${o.url}#page`,
        url: o.url,
        name: o.title,
        description: o.description,
        inLanguage: "en-US",
        isPartOf: { "@id": `${o.base}/#website` },
        about: { "@id": `${o.url}#service` },
        breadcrumb: { "@id": `${o.url}#breadcrumbs` },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${o.url}#breadcrumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: o.base },
          { "@type": "ListItem", position: 2, name: "For wedding vendors", item: o.url },
        ],
      },
      {
        "@type": "Service",
        "@id": `${o.url}#service`,
        name: "Wedding leads and vendor listing",
        serviceType: "Wedding vendor marketplace",
        provider: { "@id": `${o.base}/#organization` },
        areaServed: [
          { "@type": "State", name: "North Carolina" },
          { "@type": "State", name: "South Carolina" },
        ],
        audience: { "@type": "BusinessAudience", name: "Wedding vendors" },
      },
    ],
  };
}
