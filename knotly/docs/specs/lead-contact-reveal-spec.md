# Lead contact reveal — New / Prospect leads

## Overview
Opening a vendor's estimate (the paid lead moment) already shows the couple the vendor's contact
card. The vendor got nothing back, so they couldn't follow up off-platform. Now the reveal is
two-way, and every lead stays on the vendor's Leads page with one of two stages.

| Stage | When | Vendor sees |
|---|---|---|
| **New** | Lead received, estimate not opened yet | Couple names, location (wedding area or metro), wedding date, venue |
| **Prospect** | Couple opened the vendor's estimate, or a direct request connected | All of the above + owner's name, phone (with no-text / no-call choices), email, and when they opened it |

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
6. **LCR-5 Phone required.** The wedding owner's phone is required before any vendor is asked:
   Post to vendors, Get more estimates, and Send a direct request all fail server-side without it
   (`requireWeddingPhone`). There is no skip. Entered on Our Wedding → The basics ("Your phone *"),
   stored E.164 on `profiles.phone`. Replacing a phone verified at sign-up clears `phone_verified`.
7. **LCR-6 No texts / No calls.** Two opt-outs next to the phone (`profiles.contact_no_text`,
   `contact_no_call`). They never remove the phone requirement. Vendors see red "No calls" /
   "No texts" tags; Call and Text links only appear where allowed; with both off the vendor is told
   to use email or Knotly messages.
8. **LCR-7 Owner only.** Only the wedding owner's contact is shown to vendors. The partner can't
   change it; they see a note, and if the owner's phone is missing, posting tells them the owner
   must add it. `my_wedding_contact()` never returns the owner's number to the partner.

## Decisions / open questions
- Decided: owner's contact only; phone required with no skip; couples may opt out of texts and/or calls.
- Couples who posted before this change keep their leads; vendors see "Not shared" until they add a phone.
- Knotly itself sends no SMS or calls to couples today; when it does, it must honour these choices.
- Inquiry-origin threads (couple messaged first) also stay New until an estimate is opened.

## References
- `supabase/migrations/20261212160000_lead_contact_reveal.sql`
- `supabase/tests/092_lead_contact_reveal.test.sql`
- `src/lib/lead-board.ts`, `src/components/vendor/LeadBoard.tsx`, `src/components/vendor/CouplePhone.tsx`
- `src/lib/actions/couple-contact.ts`, `src/components/dashboard/WeddingForm.tsx` (The basics)
- `src/app/vendor/dashboard/leads/page.tsx`, `src/app/inbox/[threadId]/page.tsx`
