# Knotly Admin Dashboard (`/admin`)

> **Status: steps 1–8 BUILT (Dec 8, 2026), branch `feature/admin-dashboard`, PR #84 (not merged, migration not applied yet).** Confirmed with Sanjay: "Activated" = readiness 100 %, nudge emails come from Knotly (not a person), the team is 4–5 admins, two admin levels (admin / owner), **support runs on Help Scout** (step 9, next). See "As built" at the end for what differs from the plan.

## Overview
During Phase 1 (vendor onboarding only, `phased-launch-spec.md`) the Knotly team's job is to **sign up Carolinas vendors, get them launch-ready, and verify them**. Before this, that work was spread across `/admin/verifications`, the readiness card, the team's Google Calendar and email.

The admin **home page** answers three questions every morning:
1. **Who's new?** New vendor sign-ups.
2. **Who's stuck?** Where vendors are in onboarding and where they drop off.
3. **Who's waiting on us?** Meeting requests (owner calls), documents to review, held leads, approvals, and support conversations (Help Scout).

It also adds a **vendor 360 page**, a **Meetings** page, **Team**, **Approvals**, **Audit log** and **Nudge emails**.

### What the research says (and how it shapes this page)
- **Activation, not sign-ups, is the number that matters.** Marketplaces that only count vendor sign-ups miss supply problems for months. The headline metric is the share of signed-up vendors who reach *Activated* and *Verified*, not the raw count.
- **Track time between steps, not just counts.** Onboarding speed is the clearest lever on vendor retention, so the funnel shows median days between steps and how long each stuck vendor has been stuck.
- **Lead with an action queue.** Small ops teams work from a "needs you" list sorted by age; charts are second.
- **Support:** one queue with a channel field (not a queue per channel), at most 4 priorities, and start with a **first-response target only**. Resolution targets come later, once we know our own numbers. Auto-replies never count as a first response, and the clock pauses while waiting on the vendor.

## Decisions
| # | Decision | Status |
|---|---|---|
| A1 | `/admin` home = action queue + KPI tiles + team strip + sign-ups + onboarding funnel. | Built |
| A2 | **Test vendors excluded by default** (`is_test`), with an "Include test vendors" toggle. Today only Big Day Story is real, so numbers will be tiny; that's expected. | Built |
| A3 | **"Activated" = readiness 100 %** (the §7a readiness card). **"Onboarded" = Verified** (`verified_at` set), matching the referral definition. | **Confirmed (Dec 8)** · Built |
| A4 | Meetings v1 is **manual** (vendor clicks "I've booked" → an admin takes it and enters the time from Google Calendar). v2 syncs the team calendar read-only. | v1 built |
| A5 | Support tool: **Help Scout.** The dashboard reads support through one small adapter, so the tiles, "Needs you" card, digest and vendor 360 tab don't depend on the tool (§7). | **Confirmed (Dec 8)** · step 9 |
| A6 | Daily **admin digest email**: team counts plus each admin's own items. | Built (13:30 UTC, see As built) |
| A7 | All metrics computed **server-side**; every read goes through an admin-checked database function or the service role in admin server code; no client reads of admin data. | Built |
| A8 | **Nudge emails come from Knotly**, never from a named person: `Knotly <team@knotly.net>`, signed "— The Knotly team". Replies go to the support inbox (Help Scout). | **Confirmed (Dec 8)** · Built |
| A9 | **Team of 4–5 admins.** Calls, document reviews, approvals and stuck vendors can be **assigned** to an admin; lists have **Mine / Unassigned / All** filters. | **Confirmed (Dec 8)** · Built |
| A10 | Two admin levels: **admin** (everything day-to-day) and **owner** (also: wallet adjustments over $20, revoke verification, test-vendor flag, pricing/settings, nudge templates, manage admins). | **Confirmed (Dec 8)** · Built |

## Requirements

### 1. Access and shell
- Routes under `/admin/*`; `requireAdmin()` in every page and `adminOrError()` in every action (role from `profiles.role = 'admin'`, never from the client). Owner-only work is checked in the action **and** in the database (`assert_owner`, or the $20 check in `admin_wallet_adjust`).
- Reads use the service-role client **only** inside admin server code. New tables have RLS on with no policies.
- Sidebar: **Home · Vendors · Meetings · Verifications · Approvals** (admins: "My requests") **· Spam reports · Nudge emails · Team · Audit log · Vendor pricing** (owners only). Support, Leads, Money, AI usage, Waitlist, Referrals and System health pages come in steps 9–10.
- Top bar: environment pill (**PROD** red / **PREVIEW** amber / **DEV** grey), `PUBLIC_RELEASE` pill (Vendors only / Public), date range (Today, 7 d, 30 d, 90 d, custom; default 30 d, ET), "Include test vendors" toggle, **Mine / Unassigned / All**. Kept in the URL so links can be shared.

### 1a. Team, levels and assignment (A9, A10)
**Admin levels (A10):**

| Action | Admin | Owner |
|---|---|---|
| View everything in `/admin` | ✔ | ✔ |
| Take/assign items, mark calls, approve/reject business identity, send nudges, add notes | ✔ | ✔ |
| Wallet credit or adjustment **up to $20** per action | ✔ | ✔ |
| Wallet credit or adjustment **over $20** | request | ✔ |
| Revoke verification | request | ✔ |
| Mark/unmark test vendor | request | ✔ |
| Settings: pricing, AI allowance, nudge templates, booking URL | — | ✔ |
| Team: add, change level, remove admins | — | ✔ |

- At least one owner always exists; the last owner can't be demoted or removed.
- **Request owner approval:** owner-only buttons stay visible to admins as "Request owner approval". The request lands in the owners' "Needs you" and digest; an owner approves (the action runs once, logged with both names) or rejects. A request is decided once, even if two owners click at the same time. If the action fails after approval (e.g. the balance changed) the request shows **failed** with the reason.

**Team page** (`/admin/team`): everyone sees the team and sets their own digest. Owners add an admin by the email of an existing Knotly account (it must have no business saved and no wedding — a working vendor or couple account is never turned into an admin), change levels, and remove admins (back to a plain account). Every change is in the audit log.

**Assignment:**
- **Assignable items:** meetings (the assignee is the host), document reviews, stuck vendors ("follow-up"), approval requests (owners only).
- An item starts **Unassigned**; any admin can **Take it** or **Assign to…** another admin. No round-robin in v1.
- **Collision guard:** taking is atomic (`insert … on conflict do nothing`); the second person sees "Jordan already took this."
- **Unassigned items get louder:** an owner call within 24 h with no host turns red in "Needs you".
- **Team this week** strip on Home: per admin — calls held and assigned items.

### 2. Home: "Needs you" action queue
One card per item type with a count, the oldest item's age, unassigned / yours counts, and a link to the filtered list. Hidden when 0; red cards first, then oldest first.

| Item | Source | Turns red when |
|---|---|---|
| Owner calls booked, time not entered | `admin_meetings.status = 'requested'` | > 2 days |
| Owner calls with no host | `scheduled`, `host_admin_id` null | call within 24 h |
| Owner calls today / overdue to mark | `scheduled_at` today or earlier, still `scheduled` | 1 h past the call |
| Business documents to review | `vendor_verifications.identity_status = 'in_review'` | > 2 days |
| Owner approvals waiting (owners only) | `owner_approval_requests.status = 'pending'` | > 1 day |
| Held chat leads (out-of-area vendors) | `vendor_leads.status = 'held'` | > 3 days |
| Stuck vendors | signed up > 7 days ago, not Activated, no sign-in for 5 days | signed up > 14 days ago |
| Spam-credit requests | `lead_spam_reports.status = 'pending'` | > 2 days |
| Support conversations past first-response target | §7 adapter | step 9 |
| System problems | cron last run missed, Stripe webhook failures, Resend bounces | step 10 |

### 3. Home: KPI tiles
Value for the range; change vs the previous range of the same length (hidden when the previous value is under 5). Click → filtered list.

| Tile | Definition |
|---|---|
| New vendor sign-ups | vendor accounts created in range |
| Email verified | of those, email or phone confirmed |
| **Activated** | readiness reached **100 %** in range (A3) |
| **Verified** | `verified_at` set in range |
| Activation rate | share of the range's sign-ups that are Activated now ("40 % · 2 of 5") |
| Median days: sign-up → Activated / → Verified | timed steps only |
| Owner calls | held · booked · no-show |
| Support | Help Scout (step 9) |
| Wallet top-ups | $ via Stripe in range |
| Lead fees charged | estimate-view + page-lead fees, net of lead credits |
| Website Assistant | active subscriptions · on trial |
| Waitlist | couples + vendors added in range |

### 4. Home: new vendor sign-ups
- **Chart** (plain SVG, no chart library): sign-ups per day (per week over 60 days), stacked by **source** — direct (email), referral (`/join?ref`), Google — with a line for cumulative verified vendors.
- **Recent sign-ups table** (latest 20 in range): business (or email), category · city, "Outside NC/SC" badge, signed up (relative, exact ET on hover), source (referral code + referrer), readiness bar (✔ Activated at 100 %), verification 0/3, next step, follow-up admin.

### 5. Home: onboarding funnel
Steps for the **sign-up cohort** in the range: Signed up · Email verified · Business profile · Service area · First package · Portfolio 6+ · Knowledge base · Assistant named · **Activated** · Verification started · Owner call done · Client review · Business identity approved · **Verified**.

- Per step: count, % of sign-ups, % of previous step, **median days from the previous step**, and **stuck** (did the previous step over 7 days ago, not this one) linking to that list.
- **Weekly cohorts** view: sign-up weeks as rows; % Activated / Verified within 1, 2, 4, 8 weeks ("·" when it's too early to tell).
- Steps 2–9 come from `src/lib/readiness.ts`, so the funnel and the vendor's readiness card always agree. The "verification started" readiness item is part of 100 %, so a vendor can't be Activated without starting verification.
- **Step times:** `vendor_onboarding_events (vendor_id, step, at, source)`, first time only. `record` = exact time from existing data (sign-up, verification started, call done, identity approved, verified); `sync` = first seen by the admin home or the nightly digest (accurate to about a day); `backfill` = done before the migration, time unknown, left out of medians.

### 5a. Nudge emails (A8)
- **From:** `Knotly <team@knotly.net>` (`NUDGE_EMAIL_FROM` overrides). **Reply-To:** `SUPPORT_EMAIL` (the Help Scout mailbox). Signed "— The Knotly team". No admin name anywhere.
- **One template per step** a vendor can be stuck at (12), each with one button deep-linking to the page that fixes it. Defaults in `src/lib/admin/nudges.ts`; owners edit subject, text and button label on **Nudge emails** (stored in `app_settings` as `nudge_template:<step>`). The link can't be edited.
- **Sending:** single (with a one-off edit) from the vendor page, or bulk to any vendor list (max 50); in bulk each vendor gets the email for the step they're on.
- **Guards (in the database):** 1 per vendor per 5 days, 4 per vendor in total, skipped when the vendor unsubscribed. Test vendors are never nudged on production. A failed send gives the slot back.
- **Unsubscribe:** footer link `/api/unsubscribe/onboarding?u=…&t=…` signed with `EMAIL_LINK_SECRET` (HMAC). **No secret → no nudges** (every nudge must carry a working opt-out). Account and billing emails are unaffected.
- Each send is on the vendor's timeline and in the audit log.
- **Later:** automatic nudge after N days stuck.

### 6. Meetings (`/admin/meetings`)
"Meeting requests" are **owner calls** (verification step 1): the vendor books on the team's Google appointment page and clicks "I've booked".

**v1 (manual), built:**
- `admin_meetings (id, vendor_id, type, status, requested_at, scheduled_at, duration_min, meet_url, host_admin_id, outcome_notes, completed_by, completed_at, …)`. `type`: `owner_call` (`onboarding_help`, `demo` reserved). `status`: `requested` → `scheduled` → `completed` | `no_show` | `cancelled`. One open call per vendor.
- A trigger on `vendor_verifications` keeps it in step: "I've booked" creates a `requested` row; the existing **Mark call done** completes it. Existing booked/done calls were backfilled.
- An admin **takes** the call (becomes host), enters the time (Eastern) and Meet link, and can hand it to another admin.
- **Mark call done** = the existing verification action (spoke with + notes; for out-of-area vendors, a "Confirmed recent work in NC/SC" checkbox).
- **No-show** emails the vendor a re-book link (from Knotly) and resets "I've booked" so they can book again; 2 no-shows show a red badge. **Cancel** also lets them book again.
- Views: **Today**, **Next 7 days**, **Requested (no time yet)**, **Past** — with Mine / Unassigned / All. Metrics: requests, held, no-show rate, median days request → call, calls per admin.

**v2 (later):** read the team calendar (`calendar.events.readonly`), match booking-page events to vendors by attendee email, fill time and Meet link automatically — with the Website Assistant's Google verification.

### 7. Support — Help Scout (A5, step 9)
The dashboard talks to support only through `src/lib/admin/support.ts`:
```ts
interface SupportProvider {
  summary(range): Promise<{ open: number; breached: number; medianFirstResponseMin: number | null; byCategory: Record<string, number> }>;
  needsYou(): Promise<{ count: number; oldestAt: Date | null; unassigned: number }>;
  forVendor(vendorId, email): Promise<Array<{ id; subject; status; updatedAt; url }>>;
}
```
Home tile, "Needs you", digest and the vendor 360 **Support** tab use only this.

- **Intake:** support@knotly.net forwards to a Help Scout mailbox. The vendor-dashboard **Contact support** form (pre-fills vendor, page URL, browser) and help-chat escalation ("talk to a person") create Help Scout conversations through its API, server-side. Nudge replies arrive by Reply-To.
- `HelpScoutProvider`: counts and first-response figures from Help Scout's API; vendor conversations matched by email and a `knotly_vendor_id` custom field. A Help Scout webhook keeps a small cache `support_conversation_refs (external_id, vendor_id, status, priority, assignee, first_response_at, updated_at)` so pages don't call Help Scout on every load.
- Optional: a Help Scout sidebar app showing readiness, verification and wallet, with a link to the vendor 360.
- Assignment, saved replies, collision detection and seats for the 4–5 admins come from Help Scout.
- **Rules:** one mailbox; categories (tags) Account & sign-in · Wallet & billing · Leads & fees · Verification · Vendor Agent / AI · Website Assistant · Public page & SEO · Bug · Other; 4 priorities; first-response target only, business hours Mon–Fri 9–6 ET: Urgent 2 h, High 4 h, Normal 1 business day, Low 2 business days (to confirm).
- API credentials in Vercel env only, never in code or specs. *Confirm the Help Scout plan, per-seat price and API/webhook access when setting it up.*

### 8. Vendor 360 (`/admin/vendors/[id]`)
- **Header:** business, category, city, email; badges (Activated / Verified / Outside NC/SC / Test / no-shows / held leads); readiness, wallet, sign-up date and source; follow-up admin.
- **Tabs:** Overview (next step, **Send nudge**, leads / AI this month / nudges, admin actions) · Onboarding (readiness items, verification checks, step times) · Meetings (with actions) · Leads (by status, fees) · Wallet (adjust + transactions) · Notes · Activity (timeline of steps, verification events, admin actions with who did them and who approved, wallet top-ups/adjustments/credits).
- **Actions** (reason required, logged; owner-only ones become requests for admins): send nudge, take/assign follow-up, add note, wallet adjustment ($20 limit for admins), mark/unmark test vendor, revoke verification.
- **Not included:** impersonation; a "View public page" link instead. Support tab comes with step 9.

### 9. Other panels (step 10)
- **Leads**, **Money** (incl. outstanding balance and manual adjustments), **AI usage**, **Waitlist** (CSV export), **Referrals**, **System health** (cron last runs, Resend bounces, Vercel errors).

### 10. Admin audit log (`/admin/audit`)
- `admin_audit_log (id, admin_id, admin_level, action, target_type, target_id, reason, approved_by, before, after, created_at)`. **Insert-only**: a trigger refuses update and delete, even for the service role. Filter by admin, action, vendor. Verification events stay in `vendor_verification_events` and show on the vendor timeline.

### 11. Daily digest (A6)
- `/api/cron/admin-digest` (`CRON_SECRET`), one email per admin via Resend (`EMAIL_FROM`):
  - **Yours:** today's calls you host, items assigned to you; for owners, approvals waiting.
  - **Team:** yesterday's sign-ups, Activated, Verified, and each "Needs you" card with its unassigned count.
- Skipped when both are empty; each admin can turn it off on the Team page. The run also records onboarding steps seen for the first time.

## Data changes (migration `20261208160000_admin_dashboard.sql`, additive)
- `profiles.admin_level` (admin/owner; the only admin becomes owner), `admin_digest_opt_out`, `onboarding_emails_opt_out`; `is_owner()`, `assert_owner()`.
- `admin_audit_log` (insert-only) + `admin_log()`.
- `admin_team()`, `owner_add_admin()`, `owner_set_admin()`, `admin_set_digest()`.
- `admin_assignments` + `admin_take()`, `admin_assign()` (meeting assignee = host).
- `owner_approval_requests` + `admin_request_approval()`, `owner_decide_approval()`, `owner_mark_approval_failed()`; `admin_wallet_adjust()` ($20 limit), `owner_set_test_vendor()`.
- `admin_meetings` + trigger on `vendor_verifications` + backfill; `admin_schedule_meeting()`, `admin_close_meeting()`, `admin_meeting_list()`.
- `vendor_onboarding_events` + record backfill + `signed_up` trigger + `admin_record_onboarding_steps()`.
- `admin_notes` + `admin_add_note()`; `nudge_sends` + `admin_reserve_nudge()`, `admin_release_nudge()`; `set_onboarding_email_opt_out()`; `owner_set_nudge_template()`.
- Reads: `admin_vendor_facts()`, `admin_queue_counts()`, `admin_money_summary()`.

## Env
| Name | Where | Notes |
|---|---|---|
| `EMAIL_LINK_SECRET` | Vercel (Sensitive), `.env.local` | Signs unsubscribe links. Required for nudges. |
| `SUPPORT_EMAIL` | Vercel, `.env.local` | Help Scout mailbox, used as Reply-To on nudges. |
| `NUDGE_EMAIL_FROM` | optional | Defaults to `Knotly <team@knotly.net>`; must be on the verified Resend domain. |
| `CRON_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM` | existing | Digest and emails. |

## Tests
- **Database** (local Postgres 16 against a stub schema): the only admin becomes owner; owner-only refusals; last-owner guard; vendor/couple accounts can't become admins; take collisions; $20.00 allowed / $20.01 refused for admins; approval decided once; meeting no-show → re-book → done; taking/assigning a call sets the host; nudge caps; test vendors excluded from queue counts; audit log can't be updated or deleted; non-admins refused on reads.
- **Unit** (`src/lib/admin/admin.test.ts`): Eastern-time ranges and DST, datetime-local round trip; progress/Activated against `readiness.ts`; funnel counts, stuck lists, medians; KPIs; sign-up series by source; cohorts; nudge rendering, escaping, template overrides, unsubscribe tokens, test vendors on production; needs ordering; digest per admin and owner-only approvals.

## Build order
1. ✅ Admin shell, guards, admin levels, Team page, filter bar.
2. ✅ `vendor_onboarding_events` + backfill; database functions.
3. ✅ Home: Needs you, KPI tiles, team strip, sign-ups chart/table, funnel + stuck lists.
4. ✅ Assignment + owner approval requests.
5. ✅ Vendor 360 + notes + audit log.
6. ✅ Nudge emails (templates, Reply-To, caps, opt-out, logging).
7. ✅ Meetings v1 (manual, hosts).
8. ✅ Daily digest (per admin).
9. Support: Help Scout mailbox + API/webhook, `support.ts` adapter, in-app "Contact support" form, vendor Support tab.
10. Leads, Money, AI usage, Waitlist, Referrals, System health pages.
11. Meetings v2 calendar sync — with Google verification.

## As built (Dec 8, 2026) — differences from the plan
- **Launch-area review:** the code uses `vendors.in_launch_area` + `verified_at` (from PR #65), not a `launch_area_review` column. "Outside NC/SC · pending review" = `in_launch_area = false` and not verified.
- **Digest time:** Vercel cron runs in UTC, so it's scheduled at 13:30 UTC = **8:30 AM EST / 9:30 AM EDT**.
- **Charts:** plain SVG and Tailwind (the app has no shadcn/Recharts); nothing extra ships to the browser.
- **Step times** are recorded when the admin home or the digest first sees a step (not by triggers on every table), except the steps that already have exact times.
- **Admins added from an existing account**, not by email invite (no new invite flow).
- **Not built yet:** "Needs you" cards for support and system problems (steps 9–10); "reviews done" in the team strip.
- **Document reviews** get Take it / Assign to on the existing Verifications page (shown while a business is in review).
- **Owner-gated existing actions:** pricing (and its page), booking link and revoke verification in `src/app/admin/actions.ts` now need an owner.

## Open questions
1. **First-response targets:** are Urgent 2 h / High 4 h / Normal 1 business day / Low 2 business days realistic for the team?
2. **Owner calls:** keep one shared booking page, or give each admin their own booking page later?
3. **More meeting types now?** e.g. an optional "onboarding help" call for stuck vendors, booked from the readiness card.

## References
- `phased-launch-spec.md`: Phase 1, readiness card (§7a), out-of-area vendors (§6), waitlist (§5)
- `vendor-referrals-verification-spec.md`: verification checks, owner call, `/admin/verifications`, referrals
- `pricing-vendor-wallet-spec.md`: wallet, lead fee, spam credits, signup credit
- `vendor-public-agent-chat-spec.md`: public-chat leads, held leads
- `vendor-ai-allowance-spec.md`: `ai_usage`, allowance, overage
- `vendor-website-widget-spec.md`: subscriptions, Google Calendar verification
- `seo-listing-pages-spec.md`: `is_test`
- `parking-lot.md`: cron list (system health)
