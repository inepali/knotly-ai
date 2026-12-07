// src/app/auth/callback/route.ts — Google sends people back here (google-sso-spec.md §4).
// Swap the code for a session, then reach the same end state as the email/phone flow:
// new account → role + terms saved (or the Finish sign-up page); existing account → keep its role,
// merge a couple's guest draft and claim chats. Never changes an existing account's role.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { finishAccount } from "@/lib/auth-finish";
import { completeSignIn } from "@/lib/auth-session";
import { claimChatsFromCookies } from "@/lib/public-chat-session";
import { OAUTH_COOKIE, oauthCookieOptions, oauthSecret, readState, signState } from "@/lib/oauth-state";
import { canCreateCouple } from "@/lib/release";
import { returnOrigin } from "@/lib/site";
import { landingFor } from "@/lib/google-landing";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = await returnOrigin(req.url);
  const to = (path: string) => NextResponse.redirect(new URL(path, origin));

  const store = await cookies();
  const secret = oauthSecret();
  const state = readState(store.get(OAUTH_COOKIE)?.value, secret);
  store.delete(OAUTH_COOKIE);

  const code = url.searchParams.get("code");
  if (url.searchParams.get("error") || !code) return to("/signin?error=google");

  const sb = await supabaseServer();
  const { data, error } = await sb.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    console.error("[auth/callback]", error?.message);
    return to("/signin?error=google");
  }
  const user = data.user;
  const email = user.email?.toLowerCase() ?? null;
  const { data: profile } = await supabaseAdmin.from("profiles").select("role").eq("id", user.id).single();
  const role = profile?.role ?? "guest";

  // A brand-new Google account (handle_new_user made it 'guest').
  if (role === "guest") {
    if (state?.intent === "signup" && state.role && state.terms) {
      if (state.role === "couple" && !canCreateCouple(email)) {
        await sb.auth.signOut();
        const { error: delError } = await supabaseAdmin.auth.admin.deleteUser(user.id);
        if (delError) console.error("[auth/callback] cleanup", delError.message);
        return to("/coming-soon");
      }
      const meta = user.user_metadata ?? {};
      const done = await finishAccount(user.id, {
        role: state.role,
        method: "google",
        identifier: email,
        fullName: (meta.full_name ?? meta.name ?? null) as string | null,
      });
      await completeSignIn(state.guestId, user.id);
      return to(landingFor(done.role, state.next));
    }
    // Came from Sign in (or the cookie expired): ask for role + terms on Knotly, never assume them.
    if (secret)
      store.set(
        OAUTH_COOKIE,
        signState({ intent: "signin", role: state?.role ?? null, terms: null, next: state?.next ?? null, guestId: state?.guestId ?? null }, secret),
        oauthCookieOptions
      );
    return to(`/signup/finish${state?.role ? `?role=${state.role}` : ""}`);
  }

  // An existing account (same verified email links automatically): keep its role.
  const done = await completeSignIn(state?.guestId ?? null, user.id);
  if (done.role === "couple") await claimChatsFromCookies(user.id);
  const wrongTab = !!state?.role && state.role !== done.role && done.role !== "admin";
  return to(landingFor(done.role, state?.next ?? null, wrongTab));
}
