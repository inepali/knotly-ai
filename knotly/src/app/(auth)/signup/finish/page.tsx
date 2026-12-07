// /signup/finish — a new Google account picks Couple or Wedding vendor and accepts the terms
// (google-sso-spec.md §5). Dashboards send unfinished accounts here.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { homeFor } from "@/lib/auth";
import { isPublicRelease } from "@/lib/release";
import FinishForm from "./FinishForm";

export const metadata: Metadata = { title: "Finish sign-up · Knotly" };

export default async function FinishSignUpPage({ searchParams }: { searchParams: Promise<{ role?: string | string[] }> }) {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user || user.is_anonymous) redirect("/signin");
  const { data: profile } = await sb.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role && profile.role !== "guest") redirect(homeFor(profile.role));
  const { role } = await searchParams;
  const wanted = Array.isArray(role) ? role[0] : role;
  return <FinishForm email={user.email ?? ""} couplesOpen={isPublicRelease()} initialRole={wanted === "vendor" ? "vendor" : "couple"} />;
}
