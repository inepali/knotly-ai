// src/lib/faq.ts — every question on /faq (faq-page-spec.md), for couples and for vendors.
// Pure functions so they're easy to test. Prices come in from pricing_config and addon_catalog
// (Admin → Pricing); when one can't be read the answer drops the number instead of guessing.
// The page and its FAQPage JSON-LD are both built from buildFaq(), so they always match.
import { SITE_NAME } from "@/lib/site";
import { usdCents as usd } from "@/lib/format";
import type { VendorPricing } from "@/lib/vendor-landing";
import { LEGAL } from "@/lib/legal";

/** Bump when the questions or answers change (shown on the page, sitemap lastmod, dateModified). */
export const FAQ_UPDATED_AT = "2026-12-15";

export type FaqPrices = {
  vendor: VendorPricing | null;
  /** Referral reward per side (Admin → Pricing), or null when unknown. */
  referralCents?: number | null;
  /** Default monthly price of an extra coverage city (pricing_config.coverage_city_cents). */
  coverageCityCents?: number | null;
  /** Price of one couple add-on, when every add-on costs the same (addon_catalog). */
  addonCents?: number | null;
};

export type FaqItem = { id: string; q: string; a: string; link?: { href: string; label: string } };
export type FaqSection = { id: "couples" | "vendors"; title: string; lead: string; items: FaqItem[] };

const money = (c: number | null | undefined) => (typeof c === "number" && c > 0 ? usd(c) : null);

export function buildFaq(p: FaqPrices, o: { publicRelease: boolean }): FaqSection[] {
  const v = p.vendor;
  const fee = money(v?.lead_fee_cents) ?? "a small fee";
  const credit = money(v?.signup_credit_cents);
  const reload = money(v?.reload_step_cents);
  const assistant = money(v?.website_assistant_cents);
  const referral = money(p.referralCents);
  const city = money(p.coverageCityCents);
  const addon = money(p.addonCents);

  const couples: FaqItem[] = [
    {
      id: "is-knotly-free-for-couples",
      q: `Is ${SITE_NAME} free for couples?`,
      a: `Yes. Signing up, posting your wedding and getting estimates are free. Extras like a wedding website or RSVPs are optional add-ons${
        addon ? ` at ${addon} each` : ""
      }, paid once per wedding with no subscription. The guest list is free.`,
    },
    {
      id: "how-does-knotly-work-for-couples",
      q: `How does ${SITE_NAME} work for couples?`,
      a: "Post your date, venue, budget and the vendor types you need, once. Vendors who are free on your date and whose packages fit your budget send you estimates.",
    },
    {
      id: "how-many-estimates",
      q: "How many estimates will I get?",
      a: "You choose how many vendors of each type can send one, 5 by default. If you want more options later, you can ask for more.",
    },
    {
      id: "contact-vendors-one-by-one",
      q: "Do I have to contact vendors one by one?",
      a: "No. Vendors who fit come to you, so you don't have to message a dozen businesses. If you already like a vendor, you can also send them a request directly.",
    },
    {
      id: "who-sees-my-contact-details",
      q: "Who sees my phone number and email?",
      a: 'Until you open a vendor\'s estimate, they only see your name, area, date and venue. Once you open it, that vendor sees your phone and email so they can follow up. You can mark "no texts" or "no calls" and vendors see it.',
    },
    {
      id: "are-estimates-binding",
      q: "Are estimates binding?",
      a: `No. An estimate is a starting price to talk through with the vendor. You book and pay the vendor directly; ${SITE_NAME} never takes deposits or payments for vendors.`,
    },
    {
      id: "ask-vendor-questions",
      q: "Can I ask a vendor questions before choosing?",
      a: "Yes. Every vendor page has a chat that answers from what the vendor has told us, and anything it can't answer goes to the vendor.",
    },
    o.publicRelease
      ? {
          id: "when-can-couples-join",
          q: "When can we start?",
          a: "Today. Create a free account, add your wedding details and post them to get estimates.",
          link: { href: "/signup?role=couple", label: "Create a free account" },
        }
      : {
          id: "when-can-couples-join",
          q: "When can we start?",
          a: `${SITE_NAME} is welcoming wedding vendors in Charlotte and the Carolinas first, so there are real vendors ready when couples arrive. Join the waitlist and we'll email you as soon as couples can post.`,
          link: { href: "/coming-soon", label: "Join the waitlist" },
        },
    {
      id: "wedding-website-rsvp",
      q: "Can I make a wedding website and collect RSVPs?",
      a: "Yes. The wedding website and RSVPs are add-ons, with templates made for multi-event and cultural weddings. Your guest list is free and works with both.",
    },
    {
      id: "add-on-refunds",
      q: "Can I get a refund on an add-on?",
      a: "Yes, within 7 days of buying it if you haven't used it yet. Contact us and we'll take care of it.",
      link: { href: "/contact", label: "Contact us" },
    },
    {
      id: "are-ratings-real",
      q: "Are vendor ratings real?",
      a: "Star ratings count only reviews written by couples. Reviews a vendor adds to their own page never count toward their rating.",
    },
    {
      id: "does-knotly-ai-train-on-my-data",
      q: `Does ${SITE_NAME}'s AI train on my data?`,
      a: `No. The AI providers ${SITE_NAME} uses don't train their models on your data.`,
      link: { href: "/privacy", label: "Privacy policy" },
    },
    {
      id: "delete-account",
      q: "What happens to my data if I close my account?",
      a: "Your account data is deleted 90 days after you close it.",
      link: { href: "/privacy", label: "Privacy policy" },
    },
    {
      id: "who-runs-knotly",
      q: `Who runs ${SITE_NAME}?`,
      a: `${SITE_NAME} is run by ${LEGAL.legalName}, doing business as ${SITE_NAME}, in Tega Cay, SC. ${LEGAL.legalName} is also a wedding photographer on ${SITE_NAME} and gets no special treatment: directory listings rotate daily and nobody pays for placement.`,
    },
  ];

  const vendors: FaqItem[] = [
    {
      id: "is-knotly-free-for-wedding-vendors",
      q: `Is ${SITE_NAME} free for wedding vendors?`,
      a: `Yes. Joining, your public vendor page and sending estimates are free. You pay ${fee} only when a couple opens your estimate${
        credit ? `, and new vendors start with ${credit} of credit` : ""
      }.`,
    },
    {
      id: "how-to-get-wedding-leads-charlotte",
      q: "How do I get wedding leads in Charlotte?",
      a: `Set up your business, packages and service area on ${SITE_NAME}. When a couple in your area posts a wedding on a date you're free, with a budget your packages fit, you get the lead and can send an estimate.`,
    },
    {
      id: "answer-every-couple",
      q: "Do I have to answer every couple myself?",
      a: "No. Your assistant replies from your packages, rules and FAQs and drafts estimates for you to approve. It asks you before anything outside your rules, and you can take over any conversation.",
    },
    {
      id: "spam-or-out-of-area-leads",
      q: "What if a lead is spam or outside my area?",
      a: "Leads that turn out to be spam are credited back. Leads outside your coverage area are flagged before you spend anything, and passing on them is free.",
    },
    {
      id: "contract-or-subscription",
      q: "Is there a contract or subscription?",
      a: `No. You keep a prepaid balance${reload ? ` and top it up in ${reload} steps` : ""} when it runs low. Nothing renews unless you add an optional extra.`,
    },
    {
      id: "is-unused-balance-refundable",
      q: "Is my unused balance refundable?",
      a: "No. Balance credit isn't refundable and has no cash value, but leads that turn out to be spam are credited back to it.",
    },
    ...(referral
      ? [
          {
            id: "refer-other-vendors",
            q: "Can I refer other vendors?",
            a: `Yes. When a vendor you refer is fully set up and verified, you both get ${referral} of credit.`,
          },
        ]
      : []),
    {
      id: "what-is-verified-by-knotly",
      q: `What does "Verified by ${SITE_NAME}" mean?`,
      a: `Our team talks with the business owner, a past client leaves a review, and we confirm the business details. Unverified vendors can still use ${SITE_NAME}; they just don't show the badge.`,
    },
    {
      id: "assistant-on-my-website",
      q: "Can I put my assistant on my own website?",
      a: `Yes. The Website Assistant answers couples on your site the same way it does on ${SITE_NAME}${
        assistant ? `, for ${assistant} a month` : ", for a monthly fee"
      }${v?.website_assistant_trial_days ? ` after a ${v.website_assistant_trial_days}-day free trial` : ""}.`,
    },
    {
      id: "serve-more-cities",
      q: "Can I get leads in more than one city?",
      a: `Yes. Your home base is free. You can add more cities or metro areas to your coverage${
        city ? `; an extra city is ${city} a month` : " for a monthly fee"
      }.`,
    },
    {
      id: "who-can-join-now",
      q: "Which vendors can join right now?",
      a: "Wedding vendors in Charlotte and the Carolinas. Vendors based elsewhere who serve the area can join too; they're verified before they can connect with couples.",
    },
  ];

  return [
    {
      id: "couples",
      title: "For couples",
      lead: "Planning a wedding in Charlotte or the Carolinas.",
      items: couples,
    },
    {
      id: "vendors",
      title: "For wedding vendors",
      lead: "Getting leads and listing your business.",
      items: vendors,
    },
  ];
}

/** FAQPage (the page itself) + BreadcrumbList, tied to the site and organization on the home page. */
export function faqJsonLd(o: { base: string; title: string; description: string; sections: FaqSection[] }) {
  const url = `${o.base}/faq`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "FAQPage",
        "@id": `${url}#faqpage`,
        url,
        name: o.title,
        description: o.description,
        inLanguage: "en-US",
        dateModified: FAQ_UPDATED_AT,
        isPartOf: { "@id": `${o.base}/#website` },
        publisher: { "@id": `${o.base}/#organization` },
        about: { "@id": `${o.base}/#organization` },
        breadcrumb: { "@id": `${url}#breadcrumbs` },
        mainEntity: o.sections.flatMap((s) =>
          s.items.map((i) => ({
            "@type": "Question",
            "@id": `${url}#${i.id}`,
            name: i.q,
            acceptedAnswer: { "@type": "Answer", text: i.a },
          })),
        ),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumbs`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: o.base },
          { "@type": "ListItem", position: 2, name: "FAQ", item: url },
        ],
      },
    ],
  };
}
