// src/lib/vendor-landing.ts — copy and structured data for /for-vendors (SEO pass 2).
// The vendor questions moved to /faq (src/lib/faq.ts). VendorPricing is the shape of the
// pricing_config row both pages read.
import { isPublicRelease } from "@/lib/release";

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

/**
 * The address search engines should index for the vendor page. Before public release proxy.ts serves
 * this page at "/", so "/" is its canonical address and /for-vendors points there too (one page, one
 * URL, and the home page keeps its ranking). After release "/" is the couple page and /for-vendors
 * is its own page again.
 */
export function vendorLandingUrl(base: string, env: Record<string, string | undefined> = process.env) {
  return isPublicRelease(env) ? `${base}/for-vendors` : base;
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
          // Before public release this page is the home page, so there's no second level.
          ...(o.url === o.base ? [] : [{ "@type": "ListItem", position: 2, name: "For wedding vendors", item: o.url }]),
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
