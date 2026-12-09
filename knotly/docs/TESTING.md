# Knotly testing standards

How Knotly is tested, which tool covers which layer, and what must be green before a PR merges.
This file is the contract for humans and for the `functional-tester` sub-agent
(`.claude/agents/functional-tester.md`). When a rule here and a habit disagree, this file wins.

---

## 1. The gate: nothing merges red

Every PR into `main` must pass **all** of these checks. Branch protection marks them required.

| Check (GitHub job) | What it runs | Where | Typical time |
| --- | --- | --- | --- |
| `CI / checks` | `pnpm test` (Vitest), `tsc --noEmit`, `pnpm lint` | GitHub runner | ~2 min |
| `CI / db` | `pnpm test:db` — pgTAP RLS + function tests, each file in a rolled-back transaction | knotly-dev (linked) | ~1 min |
| `E2E / e2e` | `pnpm test:e2e` — Playwright against the PR's **Vercel Preview** deployment | Preview + knotly-dev | ~5 min |
| `CI / evals` | Vendor Agent eval set (only when `src/agent/`, `src/lib/knowledge.ts` or `evals/` change) | GitHub runner + Anthropic | ~3 min |

Rules:

- **A red check is never "flaky" until proven.** Re-run once. If it passes on re-run, open a
  `test-flake` issue with the trace and fix it within the week — don't leave a retry hiding a bug.
- **No `.only`, no un-ticketed `.skip`.** `forbidOnly` is on in CI. A `test.skip` / `test.fixme` must
  carry a reason and a requirement ID or issue link.
- **A feature PR adds or updates tests in the same PR.** New spec → new rows in
  `e2e/COVERAGE.md` → tests that cover them. A PR that changes behaviour and no test is incomplete.
- **Migrations land on knotly-dev before the PR's checks run** (`pnpm migrate` against dev), because
  `db` and `e2e` run against dev. Never against production.

---

## 2. The test pyramid at Knotly

```
                 ┌──────────────────────────┐
                 │  E2E journeys (Playwright)│  few, slow, real browser + real dev DB
                 ├──────────────────────────┤
                 │  E2E page/API checks      │  every page renders, guards, API contracts
                 ├──────────────────────────┤
                 │  DB tests (pgTAP)         │  RLS, SECURITY DEFINER RPCs, wallet math
                 ├──────────────────────────┤
                 │  Unit/route tests (Vitest)│  many, fast, pure logic + route handlers w/ mocks
                 └──────────────────────────┘
```

Put each assertion at the **lowest layer that can prove it**:

| You want to prove… | Layer | Example |
| --- | --- | --- |
| A pure function's output (pricing, dates, slugs, ICS, RSVP rules) | Vitest unit | `src/lib/wallet-view.test.ts` |
| A route handler validates input, checks auth, calls the right thing | Vitest route test with mocked Supabase | `src/app/api/auth/signup/route.test.ts` |
| A user can't read/write someone else's rows; an RPC charges $1 exactly once | pgTAP | `supabase/tests/060_wallet.test.sql` |
| The page renders, the form saves and survives reload, redirects work | Playwright | `e2e/tests/couple/our-wedding.spec.ts` |
| A whole business flow across roles (couple posts → vendor estimates → couple opens → $1 charged) | Playwright journey | `e2e/tests/journeys/` |
| The Vendor Agent behaves (escalates, answers from KB verbatim) | Evals | `evals/vendor-agent.mts` |

Never use E2E to test arithmetic or permutations of validation — that belongs in Vitest/pgTAP.

---

## 3. Technology standard

| Concern | Standard | Notes |
| --- | --- | --- |
| Unit + route tests | **Vitest** (`vitest.config.mts`) | Co-located `*.test.ts` next to the code. `@/` alias works. |
| DB / RLS tests | **pgTAP** via `supabase/tests/run.sh` | xUnit functions `tap_tests.test_*`, fixtures in `_setup.sql`, every file rolled back. |
| Functional E2E | **Playwright Test** (`playwright.config.ts`, `e2e/`) | Chromium desktop + Pixel 7 mobile project. Trace/video/screenshot on failure. |
| Accessibility | **@axe-core/playwright** | WCAG 2.1 A/AA tags; fail on `critical`, report `serious`. |
| Agent quality | **evals** (`evals/vendor-agent.mts`) | Escalation misses fail CI. |
| Package manager | **pnpm** | `pnpm install --frozen-lockfile` in CI. |
| CI | **GitHub Actions** | `.github/workflows/ci.yml`, `.github/workflows/e2e.yml` |
| E2E target | Vercel **Preview** per PR (CI) / `pnpm dev` (local) | Preview env vars point at knotly-dev. |

Versions follow `package.json`; Playwright browsers install with `pnpm exec playwright install --with-deps chromium`.

---

## 4. E2E layout and conventions

```
knotly/
├── playwright.config.ts          projects: setup → anon / couple / vendor / admin / mobile
└── e2e/
    ├── COVERAGE.md               spec → requirement → test traceability matrix (keep current!)
    ├── tsconfig.json             e2e has its own TS project
    ├── support/
    │   ├── env.ts                env loading + the DEV-ONLY safety guard
    │   ├── accounts.ts           the dedicated e2e accounts (couple, vendor, admin)
    │   ├── seed.ts               service-role seed + cleanup helpers
    │   ├── test.ts               extended `test` with fixtures (console-error guard, run id)
    │   └── pages/                page objects (SignInPage, DashboardShell, …)
    ├── setup/
    │   ├── seed.setup.ts         creates/refreshes e2e accounts + baseline data
    │   ├── auth.setup.ts         signs each role in, saves .auth/<role>.json
    │   └── cleanup.teardown.ts   removes rows created by this run
    └── tests/
        ├── public/   auth/   api/   a11y/       → run signed-out (project: anon)
        ├── couple/                                → project: couple (+ mobile)
        ├── vendor/                                → project: vendor
        ├── admin/                                 → project: admin
        └── journeys/                              → multi-role business flows
```

### Naming and tagging

- File: `<area>/<feature>.spec.ts`. One feature (≈ one spec doc) per file.
- `test.describe` = the feature/spec name; `test` title = the behaviour in plain English
  ("saves the wedding details and keeps them after reload").
- **Every test carries tags**: a level tag and the requirement or spec it proves.

  ```ts
  test("couple can save wedding details", { tag: ["@smoke", "@CP-2", "@spec:client-dashboard-my-wedding"] }, async ({ page }) => { … });
  ```

  | Tag | Meaning |
  | --- | --- |
  | `@smoke` | Fast, critical path. Runs on every PR first; must be < 2 min total. |
  | `@regression` | Full functional coverage. Runs on every PR. |
  | `@journey` | Multi-role end-to-end business flow (spec §12 acceptance scenarios). |
  | `@a11y` | Accessibility scan. |
  | `@mobile` | Also runs in the Pixel 7 project. |
  | `@CP-2`, `@VB-4`, … | Requirement IDs from `docs/spec.md`. |
  | `@spec:<file-stem>` | The spec doc in the Claude Project / `docs/specs/` the test proves. |

  Run a slice: `pnpm test:e2e --grep @smoke`, `pnpm test:e2e --grep @spec:vendor-service-area`.

### Writing tests — the rules

1. **Locate like a user.** `getByRole`, `getByLabel`, `getByText`, `getByPlaceholder` — in that order.
   CSS/XPath selectors are a last resort. If something can't be found by role or label, that is an
   accessibility bug: add a `<label>` or `aria-label` in the app, then test it.
   `data-testid` is allowed only for things with no accessible name (charts, canvases).
2. **Web-first assertions only.** `await expect(locator).toBeVisible()` auto-waits.
   Never `page.waitForTimeout()`; never `expect(await locator.isVisible()).toBe(true)`.
3. **Every test is independent.** It can run alone, in any order, in parallel. No test relies on
   data another test created. Create what you need in the test or a fixture.
4. **Unique data per run.** Anything a test creates carries the run marker from the `runId`
   fixture (e.g. a guest named `E2E 7f3a Guest`). Teardown deletes by marker.
5. **Assert outcomes, not implementation.** "Saved." appears **and** the value is still there after
   `page.reload()`. Don't assert Tailwind classes or DOM structure.
6. **Auth comes from storage state**, not from clicking through sign-in in every test. Only
   `auth/signin.spec.ts` tests the sign-in UI itself.
7. **No console errors.** The `test` fixture fails a test on an uncaught page error or a
   `console.error`. Allow-list a known message in `support/test.ts` only with an issue link.
8. **Page objects for anything used by 2+ files.** Keep them thin: locators + intent-level
   methods (`shell.openNav("Budget")`), no assertions inside except "page is ready".
9. **External services are never hit for real from E2E**: no Stripe charges (use the dev add-on
   unlock / test keys), no SMS, no AI calls (keep the e2e vendor's agent at draft-only / paused and
   don't trigger posting to real vendors). Mock at the network layer with `page.route()` when a
   page calls a third party from the browser (Google Places, Turnstile).
10. **Timeouts**: default 30 s per test, 10 s per expect. A test needing more is too big — split it
    or move the logic down the pyramid.

### Test data and the dev database

- **E2E and pgTAP run only against knotly-dev.** `e2e/support/env.ts` refuses to run when
  `NEXT_PUBLIC_SUPABASE_URL` isn't the dev project or the base URL is a production domain.
  `supabase/tests/run.sh` refuses unless linked to dev. Never weaken these guards.
- Dedicated accounts (`e2e-couple@`, `e2e-vendor@`, `e2e-admin@` on `E2E_EMAIL_DOMAIN`, default
  `knotly.net`) are separate from the manual testing accounts (`customer1..3@`, `vendor1..6@`). Tests
  never touch the manual accounts or Big Day Story.
- The e2e vendor is `is_test = true`, so it stays out of search and sitemaps.
- The password comes from `E2E_PASSWORD`. **Never commit it.** Locally: `.env.local`. CI: repo secret.
- Seed is idempotent; running it twice changes nothing. Cleanup removes only rows with the run marker
  or owned by the e2e accounts.

### Flakiness policy

- `retries: 1` in CI, `0` locally — a retry that passes is still reported as **flaky** in the HTML report.
- `trace: "on-first-retry"`, `screenshot: "only-on-failure"`, `video: "retain-on-failure"`.
- The HTML report and traces upload as a workflow artifact for 14 days. Open a trace with
  `pnpm exec playwright show-trace <zip>`.

---

## 5. Unit and route tests (Vitest) — conventions

- Co-locate: `foo.ts` → `foo.test.ts`.
- Pure logic takes its inputs as arguments (`env`, `now`, `rows`) so tests don't need mocks —
  e.g. `isPublicRelease(env)`.
- Route tests mock `@/lib/supabase/server` / `@/lib/supabase/admin` with `vi.mock` and call the
  exported `GET`/`POST` with a `Request`. Cover: bad input → 400, unauthenticated → 401/redirect,
  wrong role → 403, happy path, and the external-failure path.
- `vi.clearAllMocks()` in `beforeEach`; reset any `process.env` you change.

## 6. DB tests (pgTAP) — conventions

- One file per area, numbered: `070_<area>.test.sql`. Fixtures shared in `_setup.sql` (`tap_tests.id('a1')` etc.).
- Every new table: tests that the owner reads/writes, and that the other couple, a vendor, and
  `anon` read nothing and can't write. Every new `SECURITY DEFINER` function: test the caller checks
  and that `anon`/`authenticated` can't execute what they shouldn't.
- Money is tested in pgTAP, in cents, including the idempotency case ("charged exactly once").

---

## 7. Running tests locally

One-time setup (adds Playwright to `package.json` and the lockfile):

```bash
cd knotly
pnpm add -D @playwright/test @axe-core/playwright
pnpm exec playwright install chromium
```

```bash
cd knotly
pnpm test                          # Vitest
pnpm test:db                       # pgTAP against knotly-dev (needs `supabase link` to dev)
pnpm test:e2e                      # Playwright; starts `pnpm dev` if BASE_URL isn't set
pnpm test:e2e --grep @smoke        # just the smoke set
pnpm test:e2e --project=couple     # one role
pnpm test:e2e --ui                 # interactive runner
pnpm test:e2e:report               # open the last HTML report
BASE_URL=https://<preview>.vercel.app pnpm test:e2e   # against a preview deployment
pnpm test:all                      # unit + db + e2e
```

`.env.local` needs, in addition to the app's variables: `E2E_PASSWORD` (any strong password; the
seed sets it on the e2e accounts). Optional: `E2E_EMAIL_DOMAIN`, `BASE_URL`,
`VERCEL_AUTOMATION_BYPASS_SECRET` (for protected previews).

---

## 8. Definition of done for a feature

- [ ] Spec rows added to `e2e/COVERAGE.md` (requirement → test file → status).
- [ ] Vitest for new pure logic and every new route handler.
- [ ] pgTAP for every new table / RLS policy / RPC.
- [ ] Playwright: page renders for the right role, guard redirects the wrong role, the main form
      saves and survives reload, and the feature's key acceptance criterion as a journey if it spans roles.
- [ ] `pnpm test && pnpm test:db && pnpm test:e2e` green locally; all PR checks green.
- [ ] No new `test.skip`/`fixme` without a reason and requirement ID.

## 9. CI secrets the gate needs

| Secret | Used by | Value |
| --- | --- | --- |
| `E2E_PASSWORD` | e2e | Password for the e2e accounts (dev only) |
| `DEV_SUPABASE_URL` | e2e | knotly-dev project URL |
| `DEV_SUPABASE_SERVICE_ROLE_KEY` | e2e | knotly-dev service-role key (seed + cleanup only, never sent to the browser) |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | e2e | Vercel → Project → Deployment Protection → Protection Bypass for Automation |
| `SUPABASE_ACCESS_TOKEN` | db | Personal access token able to query knotly-dev |
| `SUPABASE_DB_PASSWORD` | db | knotly-dev database password (for `supabase link` in CI) |
| `ANTHROPIC_API_KEY` | evals | (existing) |

Then in GitHub → Settings → Branches → `main` → require status checks: `checks`, `db`, `e2e`
(and `evals`).
