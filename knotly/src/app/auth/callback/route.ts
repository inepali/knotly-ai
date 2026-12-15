// src/app/auth/callback/route.ts — Google sends people back here (google-sso-spec.md §4).
// Redirect flow only (the fallback when Google's own button can't be used). Swap the code for a
// session, then finishGoogleSession does the rest, exactly as for Google's button.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { supabaseServer } from "@/lib/supabase/server";
import { OAUTH_COOKIE, oauthSecret, readState } from "@/lib/oauth-state";
import { finishGoogleSession } from "@/lib/google-finish";
import { returnOrigin } from "@/lib/site";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = await returnOrigin(req.url);
  const to = (path: string) => NextResponse.redirect(new URL(path, origin));

  const store = await cookies();
  const state = readState(store.get(OAUTH_COOKIE)?.value, oauthSecret());
  store.delete(OAUTH_COOKIE);

  const code = url.searchParams.get("code");
  if (url.searchParams.get("error") || !code) return to("/signin?error=google");

  const sb = await supabaseServer();
  const { data, error } = await sb.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    console.error("[auth/callback]", error?.message);
    return to("/signin?error=google");
  }
  return to(await finishGoogleSession(sb, data.user, state));
}
