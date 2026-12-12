# Lead contact reveal — New / Prospect leads

## Overview
Opening a vendor's estimate (the paid lead moment) already shows the couple the vendor's contact
card. The vendor got nothing back, so they couldn't follow up off-platform. Now the reveal is
two-way, and every lead stays on the vendor's Leads page with one of two stages.

| Stage | When | Vendor sees |
|---|---|---|
| **New** | Lead received, estimate not opened yet | Couple names, location (wedding area or metro), wedding date, venue |
| **Prospect** | Couple opened the vendor's estimate, or a direct request connected | All of the above + couple's name, phone, email, and when they opened it |

## Requirements
1. **LCR-1** `vendor_lead_board()` (security definer) returns every thread for `auth.uid()` as
   vendor, newest first, excluding `queued`, `locked`, `passed` and threads with nothing sent.
   Contact columns are `null` unless the stage is `prospect` — enforced in SQL, not the UI.
2. **LCR-2** `thread_couple_contact(t)` returns the couple owner's name/phone/email to the
   thread's vendor only, once `thread_estimate_opened` or `thread_request_connected` is true
   (mirror of `thread_vendor_contact`).
3. **LCR-3** Leads page: "All leads" section with All / New / Prospect filter chips and counts.
   New rows show 🔒 "Phone and email unlock when they open your estimate". Prospect rows show
   tap-to-call / mailto links and a Message button to the conversation.
4. **LCR-4** Conversation page (vendor side): contact card for the couple once revealed.
5. No new charge: the reveal rides on the existing estimate-open fee.

## Decisions / open questions
- Contact shown is the wedding owner's profile (`couple_projects.couple_id`). Partner contact
  (`couple_project_members`) is not shown — confirm if wanted.
- Phone is `profiles.phone`; couples who signed up by email may have none ("Not shared").
- Inquiry-origin threads (couple messaged first) also stay New until an estimate is opened.

## References
- `supabase/migrations/20261212160000_lead_contact_reveal.sql`
- `supabase/tests/092_lead_contact_reveal.test.sql`
- `src/lib/lead-board.ts`, `src/components/vendor/LeadBoard.tsx`
- `src/app/vendor/dashboard/leads/page.tsx`, `src/app/inbox/[threadId]/page.tsx`
