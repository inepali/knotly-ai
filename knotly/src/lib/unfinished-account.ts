// src/lib/unfinished-account.ts — a Google account that hasn't chosen a role or accepted the terms.
import "server-only";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

/** Signed in (not anonymous) but still role 'guest': send to /signup/finish. */
export async function redirectUnfinishedAccount() {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user || user.is_anonymous) return;
  const { data: profile } = await sb.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role === "guest") redirect("/signup/finish");
}
