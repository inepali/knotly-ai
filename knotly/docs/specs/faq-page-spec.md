# FAQ Page Spec

The full spec lives in the Knotly Project (`claude/faq-page-spec.md`). This repo copy keeps the decisions and the as-built notes.

## Decisions (Dec 15, 2026)
1. One `/faq` page with two sections: Couples (`#couples`) and Vendors (`#vendors`).
2. `/for-vendors` and the couple page (`/for-couples`, later `/`) only link to the FAQ; no questions or answers on them.
3. FAQ copy lives in code (`src/lib/faq.ts`); no Admin editor for now.
4. Knotly is run by **Big Day Story dba Knotly** (replaces "Knotly LLC").
5. `FAQPage` JSON-LD on `/faq` only. Google ended FAQ rich results on May 7, 2026, but the type is still valid and still used to understand pages. Listing pages keep none (`seo-listing-pages-spec.md`).

## As built
- **`src/lib/faq.ts`**: `buildFaq(prices, { publicRelease })` returns the two sections (25 questions with live prices). Missing prices drop the number ("a small fee", "for a monthly fee"), never guess. `faqJsonLd()` builds `FAQPage` + `BreadcrumbList` from the same list, so markup always matches the page. `FAQ_UPDATED_AT`: bump when copy changes.
- **`src/lib/faq-prices.ts`**: reads `pricing_config` (default row, incl. `coverage_city_cents`) and `addon_catalog` (one price only when every one-time add-on costs the same). Each read fails soft.
- **`src/app/faq/page.tsx`**: breadcrumbs, H1, intro, jump links, H2 per section, H3 per question with its own anchor (the question links to itself, so the address can be copied), answers always in the HTML (no accordions), contact card, couple CTA (`coupleCtaLink`, waitlist in Phase 1) and vendor CTA, "Last updated". `revalidate = 3600`, like `/for-vendors`.
  - Title `Knotly FAQ | Wedding Vendors & Couples in Charlotte` (51 chars); description 144 chars; canonical `/faq`; Open Graph/Twitter.
- **Moved / removed**: `vendorLandingFaq()` and the `FaqList` component (only `/for-vendors` used them). `/for-vendors` now links to `/faq#vendors`; `CoupleHome` links to `/faq#couples`.
- **Company name**: `LEGAL.company` = "Big Day Story dba Knotly", `LEGAL.legalName` = "Big Day Story". Used by Terms, Privacy, the footer ©, and the Organization JSON-LD (`legalName`, `alternateName`) on the couple home page.
- **Links**: footer FAQ link on every public page; "Check the FAQ →" on `/contact`.
- **Sitemap**: `/faq` with `lastModified` = `FAQ_UPDATED_AT`.
- **Redirects** (`next.config.ts`, 308): `/faqs`, `/help`, `/help/faq`, `/frequently-asked-questions` → `/faq`.
- **Tests**: `src/lib/faq.test.ts` (live prices, no guessed prices, phased launch, operator name, unique anchors, JSON-LD matches the visible list).

## After merge
- Search Console: request indexing for `/faq`; re-request `/for-vendors`.
- Validate the JSON-LD with the Schema.org validator (the Rich Results Test no longer checks FAQ).
- Terms changed the company name; `TERMS_VERSION` was not bumped (no outside users yet).
