# E2E coverage matrix

Spec → requirement → tests at each layer. Keep this current in the same PR as the feature
(docs/TESTING.md §8). The `functional-tester` agent updates it on every run.

Status: ✅ covered · 🟡 partial (page renders / guard only, main behaviour not yet asserted) ·
⏳ `fixme` journey written, not yet runnable · ❌ gap (no E2E yet) · ⏸ parked spec (no code).

Find tests for a row: `pnpm test:e2e --grep @spec:<stem>` or `grep -rn "@spec:<stem>" e2e`.

## Core spec (`docs/spec.md`)

| Req | Feature | Unit (Vitest) | DB (pgTAP) | E2E | Status |
| --- | --- | --- | --- | --- | --- |
| Auth | Sign in/up, guards, roles | `lib/auth.test.ts`, `api/auth/*/route.test.ts` | `040_security` | `auth/signin`, `auth/guards`, `api/security` | ✅ |
| CP-2 | Our Wedding form, partial saves | — | `010_couple_owned` | `couple/our-wedding` | ✅ |
| CP-3 | Needs per category | `lib/matching.test.ts` | `010_couple_owned` | — | ❌ |
| CP-4 | Estimates (couple) | `lib/estimates.test.ts` | `060_wallet` | `couple/navigation` | 🟡 |
| CP-6 | Bookings | — | — | `journeys` #1 | ⏳ |
| CP-7 | Messages | `api/threads/[id]/reply` | `030_shared` | `api/security` (anon refused) | 🟡 |
| CO-1 | Budget | `lib/budget-split.test.ts` | `010_couple_owned` | `couple/navigation` | 🟡 |
| CO-2 | Checklist | `lib/checklist.test.ts` | `010_couple_owned` | `couple/navigation` | 🟡 |
| CO-3 | Wedding-day timeline | `lib/timeline.test.ts` | `010_couple_owned` | — | ❌ |
| CG-1 | Guest list | `lib/guests.test.ts` | `010_couple_owned` | `couple/navigation`, `journeys` #9 | 🟡 |
| CG-2 | Website + RSVP | `lib/wedding-site.test.ts`, `lib/rsvp.test.ts` | — | `journeys` #9 | ⏳ |
| CG-3 | Registry | `lib/registry.test.ts` | — | — | ❌ |
| CH-1 | Help assistant + 30/day cap | `agent/help.test.ts`, `lib/help-limit.test.ts` | — | `api/security`, `journeys` #10 | 🟡 |
| VA-1…4 | Vendor Agent paths, escalations, pause | `agent/vendor/gate.test.ts`, `lib/autonomy.test.ts` | `050_functions` | `journeys` #1–4, #7, #8 | ⏳ (+ evals) |
| VW-3 | Calls & texts | — | — | `journeys` #6 | ⏳ |
| VW-6 | Contracts | — | — | `journeys` #5 | ⏳ |
| VW-7 | Knowledge base | — | `020_vendor_owned` | `api/security`, `vendor/navigation` | 🟡 |
| VB-2 | Packages | `lib/package-avatar.test.ts` | `020_vendor_owned` | `vendor/navigation` | 🟡 |

## Project specs (Claude Project `claude/*.md`)

| Spec (`@spec:` tag) | E2E today | Status | Next test to add |
| --- | --- | --- | --- |
| `client-dashboard-nav` | `couple/navigation` | ✅ | — |
| `couple-dashboard-header` | `couple/navigation`, `vendor/navigation` | ✅ | Sign out returns to `/` and protects pages again |
| `client-dashboard-my-wedding` | `couple/our-wedding` | ✅ | Per-category estimate lines save |
| `form-first-migration` | `vendor/navigation`, `journeys` | ⏳ | Post → 5-per-category cap → "next 5" |
| `pricing-vendor-wallet` | `api/security` (webhook) | 🟡 | Account shows $10 signup credit; reload only under $10 (no real charge: assert the Checkout redirect URL only) |
| `vendor-ai-allowance-spec` | — | ❌ | Account "AI assistant this month" card renders allowance |
| `ai-launch-plan` | `journeys` #4 | ⏳ | Agent page shows draft-only for first 2 weeks after registration |
| `ai-model-routing-cost` | — (unit/evals) | ✅ below E2E | Stays at unit + evals level |
| `vendor-service-area` | `journeys` | ⏳ | Service area form saves radius + extra miles |
| `vendor-portfolio` | `vendor/navigation` | 🟡 | Add a video link; 25-image limit message |
| `vendor-package-avatar` | `vendor/navigation` | 🟡 | Default Knotly mark when no image |
| `vendor-public-agent-chat` | `journeys` | ⏳ | "Talk to <Agent>" popup opens on public page |
| `vendor-website-widget` | — | ❌ | `/embed/<key>` sends `frame-ancestors` CSP header |
| `vendor-agent-custom-instructions` | — | ❌ | Agent Settings saves instructions |
| `vendor-agent-consultant` | — | ❌ | Read spec; add first test |
| `vendor-referrals-verification` | `vendor/navigation` (Account sections) | 🟡 | Edit referral code; `/join?ref=` attribution |
| `vendor-social-links-knotly-score` | — | ❌ | Social links form saves; public page shows "Connected" only |
| `review-requests` | — | ❌ | `/review/<bad-token>` is a friendly 404 |
| `seo-listing-pages` | `public/pages` | ✅ | Test vendors carry `noindex` |
| `phased-launch` | `journeys` | ⏳ | Sign-up shows waitlist when `PUBLIC_RELEASE` ≠ true |
| `admin-dashboard` | `admin/dashboard`, `auth/guards` | ✅ | Wallet adjustment > $20 refused for plain admin |
| `client-add-ons` | `couple/navigation` | 🟡 | Locked add-on preview → unlock via dev switch |
| `couple-partner-access` | `journeys` | ⏳ | Invite card on Our Wedding |
| `wedding-day-timeline` | — | ❌ | Add event; print view `/client/print/timeline` |
| `venue-page` | `couple/navigation` | 🟡 | Venue name flows into Our Wedding |
| `tasks-checklist` | `couple/navigation` | 🟡 | Add task, mark done, survives reload |
| `r2-storage-migration` | — | ❌ | Avatar upload round-trip (`/media/...` serves it) |
| `google-sso` | — | ⏸ | Parked |
| `parking-lot` | — | — | Not a feature |

## Open findings from writing this suite

- Sign-in/up inputs use placeholders without `<label>`s (`AccountForm.tsx`). Tests use
  `getByPlaceholder`; adding labels would let them use `getByLabel` and fixes an a11y issue.
