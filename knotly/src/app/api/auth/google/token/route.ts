// src/app/api/auth/google/token/route.ts — finish "Continue with Google" from Google's own button
// (Google Identity Services). Google signs the person in on knotly.net itself, so its account chooser
// says "continue to knotly.net", and hands the page an ID token. Here Supabase checks that token
// (signInWithIdToken), then finishGoogleSession reaches the same end state as /auth/callback.
// No trip away from Knotly, so no state cookie: the choices arrive with the token.
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { SignupRole, TERMS_VERSION, fail, firstIssue } from "@/lib/auth";
import { googleSignInEnabled } from "@/lib/oauth-state";
import { finishGoogleSession } from "@/lib/google-finish";
import { safeReturnPath } from "@/lib/public-chat";
import { COUPLES_NOT_OPEN, betaCoupleEmails, isPublicRelease } from "@/lib/release";

const Body = z
  .object({
    /** The ID token (JWT) from Google's button. */
    credential: z.string().min(20).max(8000),
    /** The raw nonce; Google was given its SHA-256 hash, and Supabase checks the two match. */
    nonce: z.string().min(16).max(200),
    intent: z.enum(["signup", "signin"]),
    role: SignupRole.optional(),
    acceptedTerms: z.literal(true).optional(),
    next: z.string().max(300).optional(),
  })
  .refine((b) => b.intent === "signin" || b.role, { message: "Choose Couple or Wedding vendor first." })
  .refine((b) => b.intent === "signin" || b.acceptedTerms, { message: "Please accept the terms." });

export async function POST(req: Request) {
  if (!googleSignInEnabled()) return fail("Google sign-in isn't available yet. Please use your email.", 503);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { credential, nonce, intent, role, next } = parsed.data;
  // Phase 1: no couple sign-ups unless beta emails exist (finishGoogleSession checks the actual email).
  if (intent === "signup" && role === "couple" && !isPublicRelease() && betaCoupleEmails().length === 0)
    return Response.json({ ok: false, closed: true, error: COUPLES_NOT_OPEN }, { status: 403 });

  const sb = await supabaseServer();
  // Read the guest session before signing in replaces it, so a couple's draft can be merged.
  const {
    data: { user: before },
  } = await sb.auth.getUser();
  const guestId = before?.is_anonymous ? before.id : null;

  const { data, error } = await sb.auth.signInWithIdToken({ provider: "google", token: credential, nonce });
  if (error || !data.user) {
    console.error("[auth/google/token]", error?.message);
    return fail("Google sign-in didn't work. Please try again or use your email.", 401);
  }

  const redirectTo = await finishGoogleSession(sb, data.user, {
    intent,
    role: role ?? null,
    terms: intent === "signup" ? TERMS_VERSION : null,
    next: safeReturnPath(next),
    guestId,
  });
  return Response.json({ ok: true, redirectTo });
}
