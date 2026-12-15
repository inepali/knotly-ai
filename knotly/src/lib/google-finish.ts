// src/lib/google-finish.ts — what happens once Google has signed someone in (google-sso-spec.md §4).
// Shared by the redirect flow (/auth/callback) and Google's own button (/api/auth/google/token), so
// both reach the same end state as the email/phone flow:
// new account → role + terms saved (or the Finish sign-up page); existing account → keep its role,
// merge a couple's guest draft and claim chats. Never changes an existing account's role.
import "server-only";
import { cookies } from "next/headers";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { finishAccount } from "@/lib/auth-finish";
import { completeSignIn } from "@/lib/auth-session";
import { claimChatsFromCookies } from "@/lib/public-chat-session";
import { OAUTH_COOKIE, oauthCookieOptions, oauthSecret, signState, type OAuthState } from "@/lib/oauth-state";
import { canCreateCouple } from "@/lib/release";
import { landingFor } from "@/lib/google-landing";

/** Knotly's choices from before Google (role, terms, return path, guest session), or null if unknown. */
export type GoogleChoices = Omit<OAuthState, "exp"> | null;

/** Finishes a fresh Google session and returns the path to send the person to. */
export async function finishGoogleSession(sb: SupabaseClient, user: User, state: GoogleChoices): Promise<string> {
  const email = user.email?.toLowerCase() ?? null;
  const { data: profile } = await supabaseAdmin.from("profiles").select("role").eq("id", user.id).single();
  const role = profile?.role ?? "guest";

  // A brand-new Google account (handle_new_user made it 'guest').
  if (role === "guest") {
    if (state?.intent === "signup" && state.role && state.terms) {
      if (state.role === "couple" && !canCreateCouple(email)) {
        await sb.auth.signOut();
        const { error: delError } = await supabaseAdmin.auth.admin.deleteUser(user.id);
        if (delError) console.error("[google] cleanup", delError.message);
        return "/coming-soon";
      }
      const meta = user.user_metadata ?? {};
      const done = await finishAccount(user.id, {
        role: state.role,
        method: "google",
        identifier: email,
        fullName: (meta.full_name ?? meta.name ?? null) as string | null,
      });
      await completeSignIn(state.guestId, user.id);
      return landingFor(done.role, state.next);
    }
    // Came from Sign in (or the choices were lost): ask for role + terms on Knotly, never assume them.
    const secret = oauthSecret();
    if (secret)
      (await cookies()).set(
        OAUTH_COOKIE,
        signState({ intent: "signin", role: state?.role ?? null, terms: null, next: state?.next ?? null, guestId: state?.guestId ?? null }, secret),
        oauthCookieOptions
      );
    return `/signup/finish${state?.role ? `?role=${state.role}` : ""}`;
  }

  // An existing account (same verified email links automatically): keep its role.
  const done = await completeSignIn(state?.guestId ?? null, user.id);
  if (done.role === "couple") await claimChatsFromCookies(user.id);
  const wrongTab = !!state?.role && state.role !== done.role && done.role !== "admin";
  return landingFor(done.role, state?.next ?? null, wrongTab);
}
