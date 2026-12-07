// src/lib/oauth-state.ts — what we remember across the trip to Google and back (google-sso-spec.md §3).
// A short-lived, httpOnly cookie signed with OAUTH_STATE_SECRET so it can't be edited in the browser.
// The PKCE verifier itself is kept by @supabase/ssr; this only carries Knotly's own choices.
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { SignupRole } from "@/lib/auth";

export const OAUTH_COOKIE = "knotly_oauth";
export const OAUTH_COOKIE_SECONDS = 10 * 60;

const State = z.object({
  intent: z.enum(["signup", "signin"]),
  role: SignupRole.nullable(),
  /** Terms version accepted on Knotly before going to Google, or null. */
  terms: z.string().nullable(),
  /** Already cleaned by safeReturnPath. */
  next: z.string().nullable(),
  /** The anonymous guest session this browser had, for merging a couple's draft. */
  guestId: z.string().uuid().nullable(),
  exp: z.number(),
});
export type OAuthState = z.infer<typeof State>;

type Env = Record<string, string | undefined>;

/** The signing secret, or null when it isn't set (Google sign-in then stays off). */
export function oauthSecret(env: Env = process.env): string | null {
  const s = env.OAUTH_STATE_SECRET?.trim();
  return s && s.length >= 32 ? s : null;
}

/** Google sign-in is offered only once it's switched on and the secret exists. */
export function googleSignInEnabled(env: Env = process.env): boolean {
  return (env.GOOGLE_SIGNIN_ENABLED ?? "").trim().toLowerCase() === "true" && !!oauthSecret(env);
}

const mac = (payload: string, secret: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function signState(state: Omit<OAuthState, "exp">, secret: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...state, exp: now + OAUTH_COOKIE_SECONDS * 1000 })).toString("base64url");
  return `${payload}.${mac(payload, secret)}`;
}

/** The state, or null when it's missing, edited, malformed or expired. */
export function readState(raw: string | null | undefined, secret: string | null, now = Date.now()): OAuthState | null {
  if (!raw || !secret) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const want = Buffer.from(mac(payload, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const parsed = State.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
    if (!parsed.success || parsed.data.exp < now) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export const oauthCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: OAUTH_COOKIE_SECONDS,
};
