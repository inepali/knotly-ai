// src/app/api/auth/google/route.ts — start "Continue with Google" (google-sso-spec.md §3).
// Remembers Knotly's choices (role, terms, where to return, the guest session) in a signed cookie,
// then asks Supabase for Google's address. /auth/callback finishes the job.
import { z } from "zod";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { SignupRole, TERMS_VERSION, fail, firstIssue } from "@/lib/auth";
import { OAUTH_COOKIE, googleSignInEnabled, oauthCookieOptions, oauthSecret, signState } from "@/lib/oauth-state";
import { safeReturnPath } from "@/lib/public-chat";
import { COUPLES_NOT_OPEN, betaCoupleEmails, isPublicRelease } from "@/lib/release";
import { returnOrigin } from "@/lib/site";

const Body = z
  .object({
    intent: z.enum(["signup", "signin"]),
    role: SignupRole.optional(),
    acceptedTerms: z.literal(true).optional(),
    next: z.string().max(300).optional(),
  })
  .refine((b) => b.intent === "signin" || b.role, { message: "Choose Couple or Wedding vendor first." })
  .refine((b) => b.intent === "signin" || b.acceptedTerms, { message: "Please accept the terms." });

export async function POST(req: Request) {
  const secret = oauthSecret();
  if (!googleSignInEnabled() || !secret) return fail("Google sign-in isn't available yet. Please use your email.", 503);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { intent, role, next } = parsed.data;
  // Phase 1: no couple sign-ups unless beta emails exist (the callback checks the actual email).
  if (intent === "signup" && role === "couple" && !isPublicRelease() && betaCoupleEmails().length === 0)
    return Response.json({ ok: false, closed: true, error: COUPLES_NOT_OPEN }, { status: 403 });

  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  const guestId = user?.is_anonymous ? user.id : null;

  const store = await cookies();
  store.set(
    OAUTH_COOKIE,
    signState(
      {
        intent,
        role: role ?? null,
        terms: intent === "signup" ? TERMS_VERSION : null,
        next: safeReturnPath(next),
        guestId,
      },
      secret
    ),
    oauthCookieOptions
  );

  // Come back to the same host (knotly.net vs www.knotly.net) or the PKCE verifier cookie is missing.
  // Production allows only its own domain and the www twin, never any Host header.
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${await returnOrigin(req.url)}/auth/callback`,
      queryParams: { prompt: "select_account" },
      skipBrowserRedirect: true,
    },
  });
  if (error || !data.url) {
    console.error("[auth/google]", error?.message);
    return fail("We couldn't reach Google. Please try again or use your email.", 502);
  }
  return Response.json({ ok: true, url: data.url });
}
