import { describe, expect, it } from "vitest";
import { buildFaq, faqJsonLd, type FaqPrices } from "./faq";
import { LEGAL } from "./legal";

const prices: FaqPrices = {
  vendor: {
    lead_fee_cents: 199,
    reload_step_cents: 2000,
    reload_below_cents: 1000,
    signup_credit_cents: 1000,
    sms_free_monthly: 50,
    website_assistant_cents: 1900,
    website_assistant_trial_days: 14,
  },
  referralCents: 2000,
  coverageCityCents: 900,
  addonCents: 900,
};

const all = (s: ReturnType<typeof buildFaq>) => s.flatMap((x) => x.items);
const byId = (s: ReturnType<typeof buildFaq>, id: string) => all(s).find((i) => i.id === id)!;

describe("buildFaq", () => {
  it("has two sections, couples then vendors", () => {
    expect(buildFaq(prices, { publicRelease: false }).map((s) => s.id)).toEqual(["couples", "vendors"]);
  });

  it("answers with the live prices", () => {
    const s = buildFaq(prices, { publicRelease: false });
    expect(byId(s, "is-knotly-free-for-wedding-vendors").a).toContain("$1.99 only when a couple opens your estimate");
    expect(byId(s, "is-knotly-free-for-wedding-vendors").a).toContain("$10 of credit");
    expect(byId(s, "contract-or-subscription").a).toContain("$20 steps");
    expect(byId(s, "refer-other-vendors").a).toContain("$20 of credit");
    expect(byId(s, "assistant-on-my-website").a).toContain("$19 a month after a 14-day free trial");
    expect(byId(s, "serve-more-cities").a).toContain("$9 a month");
    expect(byId(s, "is-knotly-free-for-couples").a).toContain("$9 each");
  });

  it("never guesses a price when pricing can't be read", () => {
    const s = buildFaq({ vendor: null }, { publicRelease: false });
    const text = all(s).map((i) => i.a).join(" ");
    expect(text).toContain("a small fee");
    expect(text).not.toMatch(/\$\d/);
    expect(all(s).some((i) => i.id === "refer-other-vendors")).toBe(false);
  });

  it("follows the phased launch", () => {
    expect(byId(buildFaq(prices, { publicRelease: false }), "when-can-couples-join").link?.href).toBe("/coming-soon");
    expect(byId(buildFaq(prices, { publicRelease: true }), "when-can-couples-join").link?.href).toBe("/signup?role=couple");
  });

  it("names who runs Knotly", () => {
    expect(byId(buildFaq(prices, { publicRelease: false }), "who-runs-knotly").a).toContain(LEGAL.legalName);
  });

  it("gives every question a unique, URL-safe anchor", () => {
    const ids = all(buildFaq(prices, { publicRelease: true })).map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

describe("faqJsonLd", () => {
  it("marks up exactly the visible questions and ties to the site", () => {
    const sections = buildFaq(prices, { publicRelease: false });
    const g = faqJsonLd({ base: "https://knotly.test", title: "T", description: "D", sections })["@graph"] as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    const page = g[0];
    expect(page).toMatchObject({ "@type": "FAQPage", url: "https://knotly.test/faq", isPartOf: { "@id": "https://knotly.test/#website" } });
    expect(page.publisher).toEqual({ "@id": "https://knotly.test/#organization" });
    const visible = all(sections);
    expect(page.mainEntity).toHaveLength(visible.length);
    page.mainEntity.forEach((q: { name: string; acceptedAnswer: { text: string } }, n: number) => {
      expect(q.name).toBe(visible[n].q);
      expect(q.acceptedAnswer.text).toBe(visible[n].a);
    });
    expect(g[1]).toMatchObject({ "@type": "BreadcrumbList" });
  });
});
