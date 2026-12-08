import { describe, expect, it } from "vitest";
import { vendorLandingFaq, vendorLandingJsonLd, type VendorPricing } from "./vendor-landing";

const pricing: VendorPricing = {
  lead_fee_cents: 100,
  reload_step_cents: 2000,
  reload_below_cents: 1000,
  signup_credit_cents: 1000,
  sms_free_monthly: 50,
  website_assistant_cents: 1900,
  website_assistant_trial_days: 14,
};

describe("vendorLandingFaq", () => {
  it("answers with the live prices", () => {
    const faq = vendorLandingFaq(pricing, 2000);
    expect(faq[0].a).toContain("$1 only when a couple opens your estimate");
    expect(faq[0].a).toContain("$10 of credit");
    expect(faq.at(-1)!.a).toContain("$20 of credit");
  });
  it("never guesses a price when pricing can't be read", () => {
    const text = vendorLandingFaq(null).map((f) => f.a).join(" ");
    expect(text).toContain("a small fee");
    expect(text).not.toMatch(/\$\d/);
  });
});

describe("vendorLandingJsonLd", () => {
  it("ties the page and its service to the site and organization", () => {
    const g = vendorLandingJsonLd({ base: "https://knotly.test", url: "https://knotly.test/for-vendors", title: "T", description: "D" })[
      "@graph"
    ] as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(g[0]).toMatchObject({ "@type": "WebPage", isPartOf: { "@id": "https://knotly.test/#website" } });
    expect(g[2]).toMatchObject({ "@type": "Service", provider: { "@id": "https://knotly.test/#organization" } });
  });
});
