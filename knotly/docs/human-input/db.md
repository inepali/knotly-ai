# Human input inbox — db-agent
Statuses: [OPEN] · [ANSWERED] · [DONE]. Secrets go in .env.local, never here.

### [OPEN] DB-000 · <short title>
- **Needed for:** <requirement ID / task>
- **What exactly:** <value, account, or decision>
- **Where to put it:** <.env.local → VAR_NAME | reply here>
- **Blocking?** no — continuing with <mock/stub> | yes — <what>
- **Answer:**

---
## Requests

### [OPEN] DB-001 · Default contract template text
- **Needed for:** VW-6 (contract_templates); GAP Q-12
- **What exactly:** Lawyer-reviewed default contract body (markdown with the spec §7 placeholders), or a decision that vendors must always write/paste their own. I won't draft legal text.
- **Where to put it:** reply here (or add the file at `docs/legal/default-contract.md`)
- **Blocking?** no — `contract_templates` has no default row; a vendor without a template can't send contracts (the agent escalates)
- **Answer:**

### [OPEN] DB-002 · Fix vendor_availability primary key
- **Needed for:** VW-4 (vendor calendar: block dates), booking holds
- **What exactly:** Approval to replace the primary key `(vendor_id, date, status, thread_id)`. Postgres makes every PK column NOT NULL, so a vendor can't block a date without a thread. Plan: add `id uuid` PK, keep a unique index on `(vendor_id, date, status, coalesce(booking_id, thread_id))`, make `thread_id` nullable. Existing rows are kept unchanged. This changes a constraint on a table holding data, so it needs your OK.
- **Where to put it:** reply here ("approved" / "no")
- **Blocking?** no — holds can still be written with a thread id; blocking dates waits for this
- **Answer:**

### [OPEN] DB-003 · Turn on leaked-password protection
- **Needed for:** Auth hardening (Supabase security advisor `auth_leaked_password_protection`)
- **What exactly:** In the Supabase dashboard (dev, and later prod): Authentication → Policies/Passwords → enable "Leaked password protection" (checks HaveIBeenPwned). Dashboard setting, not a migration.
- **Where to put it:** reply here when done
- **Blocking?** no
- **Answer:**

### [OPEN] DB-004 · Twilio for phone verification codes
- **Needed for:** signup credit by phone, vendor texts (pricing-vendor-wallet-spec.md)
- **What exactly:** Connect a Twilio account to Supabase Auth's SMS provider (dev first). Decided
  2026-11-27: email codes unlock the $10 signup credit for now; phone comes later.
- **Where to put it:** Supabase dashboard → Authentication → Providers → Phone (no keys in the repo)
- **Blocking?** no — `/api/auth/verify` already sets `phone_verified` after a phone code, and
  `grant_signup_credit()` accepts a verified phone, so nothing else changes when it's connected
- **Answer:**

### [OPEN] DB-005 · CRON_SECRET in Vercel
- **Needed for:** the nightly wallet hold release (`/api/cron/wallet-holds`, scheduled in `vercel.json`)
- **What exactly:** A long random `CRON_SECRET` in the Vercel project's environment (Production and
  Preview). Vercel Cron sends it as `Authorization: Bearer …`; the route refuses everything without it.
  Also check the Vercel project's root directory is `knotly/`, where `vercel.json` lives.
- **Where to put it:** Vercel → Project → Settings → Environment Variables (never in the repo)
- **Blocking?** no — until it's set the job just returns 401 and holds wait (they still release
  when estimates are declined)
- **Answer:**

### [OPEN] DB-006 · Google Places API key
- **Needed for:** venue / wedding area / vendor home city pickers and the "Where's the wedding?"
  field on public-page contact cards (vendor-service-area-spec.md)
- **What exactly:** A Google Cloud API key with **Places API (New)** enabled and the key
  restricted to that one API. The browser never sees it: `/api/places/autocomplete` and the save
  actions call Google from the server. Set a daily quota / budget alert in Google Cloud.
- **Where to put it:** Vercel → Project → Settings → Environment Variables as
  `GOOGLE_PLACES_API_KEY` (Production and Preview), and in your local `.env.local`. Never in the repo.
- **Blocking?** no — without it the pickers are plain text boxes, posting doesn't require a
  venue/area, and distance falls back to the metro center (today's behaviour)
- **Answer:**

### [OPEN] DB-007 · Admin dashboard: apply the migration to knotly-dev
- **Needed for:** admin-dashboard-spec.md steps 1–8 (`20261208160000_admin_dashboard.sql`)
- **What exactly:** Run `pnpm migrate` against the **dev** Supabase project (the "knotly develop" project is paused in Supabase — resume it first, or point at whichever project is dev now). The migration was tested on a local Postgres 16 with a stub of the tables it touches, not on a real Supabase copy.
- **Where to put it:** reply here when done
- **Blocking?** yes — the new admin pages read the new tables and functions
- **Answer:**

### [OPEN] DB-008 · Who is the first owner
- **Needed for:** admin levels (A10)
- **What exactly:** The migration makes today's admin an **owner** only if there is exactly one admin. If there are several, nobody is promoted: run `update profiles set admin_level = 'owner' where email = '<your email>';` once in the SQL editor (dev, then prod at release).
- **Where to put it:** SQL editor
- **Blocking?** only if there's more than one admin today — Team, Settings and approvals need an owner
- **Answer:**

### [OPEN] DB-009 · Nudge and support email settings
- **Needed for:** onboarding nudges (spec §5a, A8) and replies going to Help Scout (A5)
- **What exactly:**
  1. `EMAIL_LINK_SECRET` — a long random string (e.g. `openssl rand -base64 32`). Signs the "Stop onboarding emails" link. **Nudges refuse to send without it.**
  2. `SUPPORT_EMAIL` — the Help Scout mailbox address that nudge replies should go to (Reply-To). Optional; without it replies go to the From address.
  3. Sender: nudges come from `Knotly <team@knotly.net>`. Confirm `team@knotly.net` is allowed on the verified Resend domain, or set `NUDGE_EMAIL_FROM` to another address on it.
- **Where to put it:** Vercel → Settings → Environment Variables (Production + Preview, mark `EMAIL_LINK_SECRET` Sensitive) and `.env.local`
- **Blocking?** no — everything else works; the nudge buttons show an error until 1 is set
- **Answer:**

### [OPEN] DB-010 · Coverage areas: migration, tests and Stripe webhook events
- **Needed for:** vendor-coverage-areas-spec.md (`20261213150000_vendor_coverage_areas.sql`)
- **What exactly:**
  1. Apply the migration to **knotly-dev** and run `bash supabase/tests/run.sh 094` (and the full suite: `match_project_vendors` and `submit_page_lead` were replaced). It was written without a database to run it against.
  2. Stripe (test mode, then live): the existing webhook endpoint already has `customer.subscription.created/updated/deleted` from the Website Assistant; nothing new to add. In the **Customer Portal** settings, make sure "Update quantities / switch plans" is **off** (areas are only added and removed in Knotly).
  3. Try it end to end on preview: add a metro (Checkout), add a city (charged to the card on file), remove one (stays until period end), Keep it.
- **Where to put it:** reply here when done
- **Blocking?** yes for release — the Business page section and matching need the new tables and functions
- **Answer:**
