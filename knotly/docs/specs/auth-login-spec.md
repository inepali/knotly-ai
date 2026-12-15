# Login & Sign-up Spec (AU)

Sign in, sign up, password reset and Google for couples, vendors and admins. Everyone uses one
page, `/signin`. New accounts are created at `/signup`.

**IDs:** `AU-<feature>.<story>`. Each story's ID is also in the code comments, so a search for
`AU-1.2` finds every file involved. To report a problem, quote the story ID.

**Status:** ✅ was already live before branch `Dipson_homepage_login` · 🆕 added or changed on that branch.

## Features

| Feature | What it covers | Main files |
|---|---|---|
| **AU-1** Sign in | `/signin`: email or phone first, then a one-time code or a password | `src/components/auth/AccountForm.tsx`, `src/app/api/auth/signin/**` |
| **AU-2** Sign up | `/signup`: choose a role, verify with a code, set a password, accept the terms | `AccountForm.tsx`, `src/app/api/auth/signup`, `src/app/api/auth/verify` |
| **AU-3** Password reset | "Forgot password?": a code, then a new password | `AccountForm.tsx`, `src/app/api/auth/reset/**` |
| **AU-4** Google | "Continue with Google", finishing sign-up, the role notice | `GoogleButton.tsx`, `src/app/api/auth/google`, `src/app/auth/callback`, `src/app/(auth)/signup/finish` |
| **AU-5** Auth emails | The Supabase email templates that carry the codes | `supabase/templates/*.html`, `supabase/config.toml` |

---

## AU-1 Sign in

The flow on `/signin`:

```
identify ──Continue──▶ signinCode ──code ok──▶ role's home (or ?next=)
   │                     │  ▲
   │ (last used password)│  │ "Email me a code instead"
   ▼                     ▼  │
signinPassword ◀── "Use my password instead"
   │
   └─ "Forgot password?" ─▶ AU-3
```

### AU-1.1 Email first 🆕
- The sign-in card first asks only for the email or phone, under the Google button, and has a **Continue** button.
- The Email/Phone toggle appears only when `SMS_CODES_ENABLED=true`.
- **Done when:** the password box isn't shown until after Continue.
- Files: `AccountForm.tsx` (mode `identify`).

### AU-1.2 Sign in with a one-time code (default) 🆕
- Continue sends a code to the email or phone and moves to the code step.
- If the code is pasted or autofilled, the person is signed in without pressing anything. If they type it, they press **Sign in**.
- Codes from 6 to 10 digits are accepted; the form doesn't assume 6.
- **Done when:** a real account receives a code, enters it, and lands on its home.
- Files: `AccountForm.tsx` (mode `signinCode`), `src/app/api/auth/signin/code/route.ts`, `src/app/api/auth/signin/verify/route.ts`.
- Tests: `src/app/api/auth/signin/code/route.test.ts`, `src/app/api/auth/signin/verify/route.test.ts`.

### AU-1.3 Sign in with a password 🆕 (the step is new; the route was already live)
- The password step shows the email or phone in a chip with a **Change** link, then the password box, **Forgot password?** (AU-3), and **Email me a code instead** (or "Text me…" for a phone).
- **Done when:** a correct password signs in, and a wrong one shows "That email/phone and password don't match."
- Files: `AccountForm.tsx` (mode `signinPassword`), `src/app/api/auth/signin/route.ts`.

### AU-1.4 Resend code and switch method 🆕
- On the code step: **Resend code**, which is disabled for 30 seconds after each send and shows the countdown.
- Also: **Use my password instead**, **Use a different email/number**, and the line "No code? Check the email, or create an account".
- Too many sends in a row shows "Too many codes sent…" (HTTP 429).

### AU-1.5 Remember how this device signed in 🆕
- After a successful sign-in, `localStorage["knotly:last-signin"]` saves `{ how, method, identifier }`.
- On the next visit:
  - the email or phone box is prefilled;
  - a line says "Last time you signed in with Google / a code / your password";
  - **Not you?** clears the saved value.
- If the last method was a password and the same email is entered, Continue goes straight to the password step and no code is sent.
- If the last method was Google, the Google button shows a **Last used** badge (AU-4.5).
- Files: `src/lib/last-signin.ts`, `AccountForm.tsx`, `GoogleButton.tsx`.

### AU-1.6 Subtitle that fits where the person came from 🆕
| `?next=` starts with | Subtitle |
|---|---|
| `/wedding-vendors/` | "Sign in to keep chatting with this vendor." |
| `/join-wedding/` | "Sign in to join the wedding you were invited to." |
| anything else, or nothing | "Welcome back. We'll send you a code to sign in." |

- Files: `src/components/auth/AuthPanel.tsx`.

### AU-1.7 Step motion and focus 🆕
- Each step fades in over 180 ms, and the step's first field takes focus.
- The motion is off for people who ask their system for less motion.
- Files: `.animate-step-in` in `src/app/globals.css`, the keyed wrapper in `AccountForm.tsx`.

### AU-1.8 Doesn't reveal who has an account 🆕
- `/api/auth/signin/code` answers `{ ok: true }` whether or not an account exists. It uses `shouldCreateUser: false`, so nothing is ever created and a stranger gets no code.
- No greeting by role is shown before sign-in.

### AU-1.9 What happens after sign-in ✅
- The person goes to their role's home (`homeFor` in `src/lib/auth.ts`), or for a couple, to a safe `?next=` path (`safeReturnPath`).
- A couple's guest draft from this visit is merged (`completeSignIn` in `src/lib/auth-session.ts`), and their public-page chats are claimed (`claimChatsFromCookies`).
- This applies to sign-in by code, by password, after a reset, and with Google.

### AU-1.10 Already signed in ✅
- Someone already signed in who opens `/signin` or `/signup` is sent to their home.
- A Google account that hasn't picked a role yet stays.
- Files: `src/app/(auth)/layout.tsx`.

---

## AU-2 Sign up ✅

### AU-2.1 Choose an account type ✅
- Before launch (`PUBLIC_RELEASE` not `true`): vendors only, and couples see a waitlist link.
- After launch: "Planning a wedding" or "Wedding vendor". See `src/lib/release.ts`.

### AU-2.2 Verify with a code, set a password, accept the terms ✅
- The flow is `signup`, then `code`. `/api/auth/signup` sends the code; `/api/auth/verify` checks it, sets the password, and records the terms and the role.
- Tests: `src/app/api/auth/signup/route.test.ts`, `src/app/api/auth/verify/route.test.ts`.

### AU-2.3 The account already exists ✅ (now lands on AU-1.1 🆕)
- If signup finds an existing account, it switches to the sign-in step with "Looks like you already have an account…".
- "Already have an account? Sign in" also opens the email-first step.

---

## AU-3 Password reset ✅

### AU-3.1 Request a reset code ✅
- "Forgot password?" goes to the `forgot` mode, which calls `/api/auth/reset/request`.
- The answer is the same whether or not an account exists.

### AU-3.2 Set a new password ✅
- The `reset` mode takes the code, the new password and a confirmation, then calls `/api/auth/reset/confirm`, which also signs the person in.
- 🆕 A successful reset is remembered as a password sign-in (AU-1.5).

---

## AU-4 Google ✅

### AU-4.1 Continue with Google ✅
- `GoogleButton.tsx` calls `/api/auth/google`, then Supabase OAuth, which returns to `/auth/callback`.
- The button appears only when `googleSignInEnabled()` is true.

### AU-4.2 In-app browsers ✅
- Facebook, Instagram and TikTok in-app browsers can't use Google sign-in. There the button is replaced by "Open in Safari or Chrome" and a **Copy link** button.

### AU-4.3 Finish sign-up for a new Google account ✅
- `/signup/finish`: the person picks a role and accepts the terms.

### AU-4.4 Wrong-tab role notice ✅
- `RoleNotice.tsx`, shown with `?notice=role`.

### AU-4.5 "Last used" badge 🆕
- A badge shows on the Google button when this device last signed in with Google (AU-1.5).

---

## AU-5 Auth emails

### AU-5.1 Sign-in code email 🆕 ⚠️ manual step
- `supabase/templates/magic_link.html` shows `{{ .Token }}`. It's wired in `supabase/config.toml` under `[auth.email.template.magic_link]`.
- **Production:** paste it into Supabase → Auth → Email Templates → **Magic Link**. Until then, production emails contain a link and no code, so AU-1.2 can't work.

### AU-5.2 Reset code email ✅
- `supabase/templates/recovery.html`.

### AU-5.3 Signup code email ✅
- `supabase/templates/email_change.html`.

---

## When something breaks

| Symptom | Story | Look at |
|---|---|---|
| "Continue" does nothing / error under the box | AU-1.1, AU-1.2 | Network tab: `/api/auth/signin/code`; email format check in `Identifier` (`src/lib/auth.ts`) |
| Code never arrives (email) | AU-5.1, AU-1.2 | Magic Link template in Supabase (must show `{{ .Token }}`); Supabase Auth logs; rate limit |
| Code never arrives (text) | AU-1.2 | `SMS_CODES_ENABLED`, Twilio in Supabase Auth |
| "That code didn't work" with a fresh code | AU-1.2 | `verifyOtp` type in `signin/verify/route.ts` (`email` / `sms`); `otp_length` / expiry in Supabase |
| Pasted code doesn't sign in automatically | AU-1.2 | `onCodeChange` in `AccountForm.tsx` |
| Resend button stuck on a countdown | AU-1.4 | `resendAt` / `now` timer in `AccountForm.tsx` |
| Wrong email prefilled / goes straight to password | AU-1.5 | `localStorage["knotly:last-signin"]`, `src/lib/last-signin.ts` ("Not you?" clears it) |
| Signed in but lands on the wrong page | AU-1.9 | `homeFor`, `safeReturnPath`, `onDone` in `AuthPanel.tsx` |
| Guest wedding not merged / chats missing after sign-in | AU-1.9 | `completeSignIn`, `claimChatsFromCookies` |
| Google button missing | AU-4.1 | `googleSignInEnabled()` env |
| Signup says couples closed | AU-2.1 | `PUBLIC_RELEASE`, `PUBLIC_RELEASE_BETA_EMAILS` |

## How to test
- **Automated:** `pnpm test` (route tests listed above) and `pnpm lint`.
- **By hand on `/signin`, one line per story:**
  - AU-1.1: the card shows the email box and Continue
  - AU-1.2: Continue, paste the code, land on your home
  - AU-1.3: "Use my password instead", sign in
  - AU-1.4: resend countdown, switch method
  - AU-1.5: sign out, revisit `/signin`, check the prefill and that "Not you?" clears it
  - AU-1.6: open `/signin?next=/wedding-vendors/<city>/<category>/<slug>` and check the subtitle
  - AU-1.8: an unknown email shows the code step and no email is sent
