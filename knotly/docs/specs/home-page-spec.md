# Home Page Spec (HP)

The public front door at `/`. It serves both sides of the marketplace: one shared line on what
Knotly is, then a "door" each for couples and vendors. Each door leads deeper (`/for-couples`,
`/for-vendors`).

**IDs:** `HP-<feature>.<story>`. Each story's ID is also in the code comments, so a search for
`HP-2.1` finds the code. To report a problem, quote the story ID.

**Status:** ✅ was already live before branch `Dipson_homepage_login`. That branch changed nothing on
the home page. It changed only sign-in (see `auth-login-spec.md`), which the home page links to
through the header (HP-7).

## Features

| Feature | What it covers | Main files |
|---|---|---|
| **HP-1** Hero | Headline and eyebrow | `src/app/page.tsx` |
| **HP-2** Audience doors | Two equal cards, couples and vendors | `src/components/home/AudienceDoors.tsx` |
| **HP-3** How it works | Four steps covering both sides, plus the hero picture | `src/app/page.tsx`, `src/components/home/HeroPicture.tsx` |
| **HP-4** What each side gets | Two benefit cards | `src/app/page.tsx` |
| **HP-5** Final call to action | Cyan band with two buttons | `src/app/page.tsx` |
| **HP-6** SEO | Title, description, canonical, Open Graph, JSON-LD | `src/app/page.tsx`, `src/lib/site.ts`, `src/lib/vendor-seo.ts` |
| **HP-7** Header and footer | Site nav, Sign in / Sign up | `src/components/ui/SiteHeader.tsx`, `src/components/ui/SiteFooter.tsx` |
| **HP-8** Launch phase switch | Couples' buttons change before and after launch | `src/lib/release.ts` |

---

## HP-1 Hero ✅
### HP-1.1 Headline ✅
- The eyebrow reads "Charlotte & the Carolinas".
- The H1 reads "Knotly matches couples with wedding vendors **who are free on their date.**"
- There's a soft cyan gradient behind it.

## HP-2 Audience doors ✅
### HP-2.1 Two equal doors ✅
- "Planning a wedding?" and the vendor door have the same size and the same button style, so neither side looks like an afterthought.
- Each has a main button and a "How it works for…" link.

### HP-2.2 Couple door follows the launch phase ✅
- Before launch, the couple door shows an "Opening soon" badge and its button is **Join the waitlist**, which goes to `/coming-soon`.
- After launch, the button is **Post your wedding, free**, which goes to `/signup`.
- See HP-8.

## HP-3 How it works ✅
### HP-3.1 Steps for both sides ✅
- Four cards, `STEPS` in `page.tsx`, tagged Couple or Vendor:
  1. Post your wedding
  2. Get the lead
  3. Send a price
  4. Compare and book
- The section has the anchor `#how`.

### HP-3.2 Hero picture ✅
- `HeroPicture.tsx` shows a couple's post, then estimates arriving.
- It's drawn in CSS with no screenshots, and it doesn't move.
- The names in it are made up.

## HP-4 What each side gets ✅
### HP-4.1 Benefit cards ✅
- Two cards, `SIDES` in `page.tsx`, each with three checklist items.
- Links: "More for couples" goes to `/for-couples`; "More for vendors" goes to `/for-vendors`.

## HP-5 Final call to action ✅
### HP-5.1 "Ready when you are" ✅
- The couple button follows HP-2.2.
- **Join as a vendor, free** goes to `/signup?role=vendor`.

## HP-6 SEO ✅
### HP-6.1 Metadata ✅
- The title puts the search words first: "Wedding Vendors in Charlotte & the Carolinas | Knotly".
- The page also has a description, canonical URL, Open Graph and Twitter card.
- It is rebuilt at most once an hour (`revalidate = 3600`).

### HP-6.2 Structured data ✅
- JSON-LD with `WebSite` and `Organization` entries: address, social links, and areas served (NC and SC).

## HP-7 Header and footer ✅
### HP-7.1 Sign in / Sign up entry points ✅
- The header links to `/signup` and `/signin`. The mobile menu has the same two buttons.
- `/signin` is the AU-1 flow.

### HP-7.2 Skip link ✅
- "Skip to main content" jumps to `#main` (visible on keyboard focus).

## HP-8 Launch phase switch ✅
### HP-8.1 `PUBLIC_RELEASE` ✅
- It's read on each render through `isPublicRelease()`.
- If the value is missing or misspelled, the site treats couples as closed.
- A new value takes effect on the next deploy.

---

## When something breaks

| Symptom | Story | Look at |
|---|---|---|
| Couple button says waitlist after launch (or the reverse) | HP-2.2, HP-8.1 | `PUBLIC_RELEASE` env on Vercel; redeploy |
| One door bigger / different from the other | HP-2.1 | `AudienceDoors.tsx` |
| Hero picture broken or misaligned | HP-3.2 | `HeroPicture.tsx` |
| Wrong title / missing from Google | HP-6.1, HP-6.2 | `metadata` and JSON-LD in `page.tsx`, `siteUrl()` |
| Home page shows stale content | HP-6.1 | `revalidate = 3600` (up to 1 hour) |
| Sign in button goes to the wrong place | HP-7.1 | `SiteHeader.tsx` |
| Sign in page itself broken | AU-1 | `auth-login-spec.md` |

## How to test
- **By hand:** open `/` with `PUBLIC_RELEASE` on and then off, and check HP-2.2 and HP-5.1.
- **Links:** click every link and button on the page (HP-2, HP-4, HP-5, HP-7).
- **Search data:** view the page source and check the title and the JSON-LD (HP-6).
