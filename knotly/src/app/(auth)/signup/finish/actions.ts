"use server";
// Finish sign-up for a new Google account: role + terms, then the same welcome steps as email.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { SignupRole, homeFor } from "@/lib/auth";
import { finishAccount } from "@/lib/auth-finish";
import { completeSignIn } from "@/lib/auth-session";
import { landingFor } from "@/lib/google-landing";
import { OAUTH_COOKIE, oauthSecret, readState } from "@/lib/oauth-state";
import { COUPLES_NOT_OPEN, canCreateCouple } from "@/lib/release";

export async function finishGoogleSignup(_prev: { error?: string }, form: FormData): Promise<{ error?: string }> {
  const role = SignupRole.safeParse(form.get("role"));
  if (!role.success) return { error: "Choose Couple or Wedding vendor." };
  if (form.get("terms") !== "on") return { error: "Please accept the terms." };

  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user || user.is_anonymous) redirect("/signin");
  const { data: profile } = await supabaseAdmin.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role && profile.role !== "guest") redirect(homeFor(profile.role));

  const email = user.email?.toLowerCase() ?? null;
  if (role.data === "couple" && !canCreateCouple(email)) return { error: COUPLES_NOT_OPEN };

  const store = await cookies();
  const state = readState(store.get(OAUTH_COOKIE)?.value, oauthSecret());
  store.delete(OAUTH_COOKIE);

  const meta = user.user_metadata ?? {};
  const done = await finishAccount(user.id, {
    role: role.data,
    method: "google",
    identifier: email,
    fullName: (meta.full_name ?? meta.name ?? null) as string | null,
  });
  await completeSignIn(state?.guestId ?? null, user.id);
  redirect(landingFor(done.role, state?.next ?? null));
}
