// src/app/faq/page.tsx — /faq: every Knotly question in one indexable page, in two sections
// (couples, vendors). Questions come from src/lib/faq.ts with live prices; the visible answers and the
// FAQPage JSON-LD are built from the same list (faq-page-spec.md). Answers are always in the HTML
// (no accordions), and each question has its own anchor (/faq#is-knotly-free-for-wedding-vendors).
import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { SiteFooter } from "@/components/ui/SiteFooter";
import { SiteHeader } from "@/components/ui/SiteHeader";
import { OG_BASE, SITE_NAME, siteUrl } from "@/lib/site";
import { jsonLdString, websiteNode } from "@/lib/vendor-seo";
import { isPublicRelease } from "@/lib/release";
import { coupleCtaLink } from "@/lib/listing";
import { FAQ_UPDATED_AT, buildFaq, faqJsonLd } from "@/lib/faq";
import { loadFaqPrices } from "@/lib/faq-prices";

export const revalidate = 3600; // same as /for-vendors: a price change in Admin shows within the hour

const TITLE = `${SITE_NAME} FAQ | Wedding Vendors & Couples in Charlotte`;
const DESCRIPTION =
  "Answers about Knotly, the Charlotte and Carolinas wedding marketplace: how couples get free estimates, how vendors get leads, and what it costs.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: `${siteUrl()}/faq` },
  openGraph: { ...OG_BASE, url: `${siteUrl()}/faq`, title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

const updated = new Date(`${FAQ_UPDATED_AT}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function FaqPage() {
  const open = isPublicRelease();
  const sections = buildFaq(await loadFaqPrices(), { publicRelease: open });
  const base = siteUrl();
  const ld = faqJsonLd({ base, title: TITLE, description: DESCRIPTION, sections });
  const couple = coupleCtaLink({ open });

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        <section className="py-12 sm:py-16">
          <Container>
            <div className="mx-auto max-w-3xl">
              <nav aria-label="Breadcrumb" className="text-sm text-gray-500">
                <ol className="flex gap-2">
                  <li>
                    <Link href="/" className="hover:text-gray-900">Home</Link>
                  </li>
                  <li aria-hidden="true">›</li>
                  <li aria-current="page" className="text-gray-700">FAQ</li>
                </ol>
              </nav>
              <h1 className="mt-5 font-display text-4xl font-extrabold tracking-tight text-gray-900 sm:text-5xl">
                {SITE_NAME} FAQ: wedding estimates, vendor leads and pricing
              </h1>
              <p className="mt-5 text-lg text-gray-600">
                {SITE_NAME} is a wedding vendor marketplace for Charlotte and the Carolinas. Couples post their wedding once and get
                estimates; vendors get leads that fit their date, area and prices.
              </p>
              <nav aria-label="FAQ sections" className="mt-8 flex flex-wrap gap-3">
                {sections.map((s) => (
                  <Button key={s.id} href={`#${s.id}`} variant="outline">
                    {s.title}
                  </Button>
                ))}
              </nav>
            </div>
          </Container>
        </section>

        {sections.map((s, n) => (
          <section key={s.id} aria-labelledby={s.id} className={n % 2 ? "py-14" : "border-y border-gray-100 bg-gray-50 py-14"}>
            <Container>
              <div className="mx-auto max-w-3xl">
                <h2 id={s.id} className="scroll-mt-8 font-display text-3xl font-bold tracking-tight text-gray-900">
                  {s.title}
                </h2>
                <p className="mt-2 text-base text-gray-600">{s.lead}</p>
                <div className="mt-8 divide-y divide-gray-100 rounded-2xl bg-white px-5 shadow-sm ring-1 ring-gray-200/70 sm:px-7">
                  {s.items.map((i) => (
                    <div key={i.id} className="py-5">
                      <h3 id={i.id} className="scroll-mt-8 text-lg font-semibold text-gray-900">
                        <a href={`#${i.id}`} className="hover:text-cyan-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700">
                          {i.q}
                        </a>
                      </h3>
                      <p className="mt-2 text-[0.9375rem] leading-6 text-gray-600">{i.a}</p>
                      {i.link && (
                        <p className="mt-2 text-sm">
                          <Link href={i.link.href} className="font-semibold text-cyan-700 underline-offset-4 hover:underline">
                            {i.link.label} →
                          </Link>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                {s.id === "vendors" && (
                  <p className="mt-4 text-sm text-gray-600">
                    Privacy, AI and who runs {SITE_NAME}:{" "}
                    <a href="#does-knotly-ai-train-on-my-data" className="text-cyan-700 underline">AI and your data</a>,{" "}
                    <a href="#delete-account" className="text-cyan-700 underline">closing your account</a>,{" "}
                    <a href="#who-runs-knotly" className="text-cyan-700 underline">who runs {SITE_NAME}</a>.
                  </p>
                )}
              </div>
            </Container>
          </section>
        ))}

        <section className="py-16">
          <Container>
            <div className="mx-auto max-w-3xl space-y-6">
              <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-gray-200/70">
                <h2 className="font-display text-xl font-bold text-gray-900">Still have a question?</h2>
                <p className="mt-1 text-gray-600">Send the {SITE_NAME} team a message and we&apos;ll get back to you.</p>
                <Button href="/contact" variant="outline" className="mt-4">
                  Contact us
                </Button>
              </div>
              <div className="flex flex-wrap gap-3">
                <Button href={couple.href} color="cyan" size="lg">
                  {open ? "Couples: get free estimates" : "Couples: join the waitlist"}
                </Button>
                <Button href="/signup?role=vendor" variant="outline" size="lg">
                  Vendors: join free
                </Button>
              </div>
              <p className="text-sm text-gray-500">Last updated {updated}</p>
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
