// src/lib/release.ts — the phased launch switch (phased-launch-spec.md).
//
//   PUBLIC_RELEASE=true   couples and vendors can join.
//   anything else         Phase 1: vendors only. Couples see the waitlist; existing couples can
//                         still sign in. Fail closed: a missing or misspelled value keeps couples out.
//   PUBLIC_RELEASE_BETA_EMAILS   comma-separated emails that may still sign up as couples (testing).
//
// Server-only on purpose (no NEXT_PUBLIC_ prefix): pages pass the value down as a prop.
// This is the only file that reads these variables. Vercel applies a changed value on the next deploy.

type Env = Record<string, string | undefined>;

export function isPublicRelease(env: Env = process.env): boolean {
  return (env.PUBLIC_RELEASE ?? "").trim().toLowerCase() === "true";
}

export function betaCoupleEmails(env: Env = process.env): string[] {
  return (env.PUBLIC_RELEASE_BETA_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/** May this person create a new couple account? Always after release; before it, beta emails only. */
export function canCreateCouple(email?: string | null, env: Env = process.env): boolean {
  if (isPublicRelease(env)) return true;
  const e = email?.trim().toLowerCase();
  return !!e && betaCoupleEmails(env).includes(e);
}

export const COUPLES_NOT_OPEN = "Knotly opens for couples soon. Join the waitlist and we'll email you.";

/**
 * Text-message codes for sign-up and sign-in. Off until Twilio is set up in Supabase Auth
 * (SMS_CODES_ENABLED=true); until then the forms offer email only.
 */
export function smsCodesEnabled(env: Env = process.env): boolean {
  return (env.SMS_CODES_ENABLED ?? "").trim().toLowerCase() === "true";
}
