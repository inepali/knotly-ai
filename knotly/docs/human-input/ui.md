# Human input inbox — ui-agent
Statuses: [OPEN] · [ANSWERED] · [DONE]. Secrets go in .env.local, never here.

### [OPEN] UI-000 · <short title>
- **Needed for:** <requirement ID / task>
- **What exactly:** <value, account, or decision>
- **Where to put it:** <.env.local → VAR_NAME | reply here>
- **Blocking?** no — continuing with <mock/stub> | yes — <what>
- **Answer:**

---
## Requests

### [OPEN] UI-PC1 · Cloudflare Turnstile for the public-page chat contact card
- **Needed for:** vendor-public-agent-chat-spec.md (lead capture: "Honeypot field plus Cloudflare Turnstile on submit")
- **What exactly:** a Turnstile site key + secret for knotly.net, and a yes/no on adding it. Leads now cost vendors $1, so bot submits cost real money.
- **Where to put it:** .env.local → NEXT_PUBLIC_TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY
- **Blocking?** no — shipping with a honeypot, per-IP/per-vendor caps, a disposable-email block, and "flagged" (free, unverified) leads when one address hits 5+ vendors a day.
- **Answer:**

### [OPEN] UI-PC2 · Phone verification on public-page leads
- **Needed for:** vendor-public-agent-chat-spec.md, open question 3 (TBD)
- **What exactly:** decide whether the contact card's phone number must be verified (NumID) before the lead is charged.
- **Where to put it:** reply here
- **Blocking?** no — phone is optional and unverified for v1.
- **Answer:**

### [OPEN] UI-CT1 · Contact page phone number and support hours
- **Needed for:** /contact (src/lib/contact.ts)
- **What exactly:** the phone number and support hours to show, if any, and confirm "Charlotte, NC" as the office line. Messages go to SUPPORT_EMAIL (Help Scout), falling back to support@knotly.net.
- **Where to put it:** src/lib/contact.ts → CONTACT.phone, CONTACT.hours (or reply here)
- **Blocking?** no — the phone and hours rows stay hidden until they're filled in.
- **Answer:**

### [PARTLY ANSWERED] UI-LG1 · Legal review of /terms and /privacy
- **Needed for:** src/app/terms/page.tsx, src/app/privacy/page.tsx (facts in src/lib/legal.ts)
- **What exactly:** (1) the company's legal name and state of formation; (2) confirm North Carolina law and Mecklenburg County courts (or choose arbitration); (3) confirm the retention periods (90 days after an account closes; billing records up to 7 years); (4) confirm Anthropic/OpenAI no-training terms apply to our accounts (API defaults; Vercel AI Gateway if used); (5) lawyer review of both documents, especially AI messaging, vendor fees and the liability limit.
- **Where to put it:** src/lib/legal.ts, or reply here
- **Blocking?** no — drafts are live once merged; replace the facts when confirmed.
- **Answer:** (Dec 9, 2026) (1) Knotly LLC, being registered. (2) South Carolina law, York County courts. (3) 90 days after an account closes is fine. (4) Confirmed: our AI providers don't train on our data. Still open: (5) lawyer review.
