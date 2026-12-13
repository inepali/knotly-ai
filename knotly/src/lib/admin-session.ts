// src/lib/admin-session.ts — who's asking, for admin pages and server actions.
// Admins are set in the database (profiles.role = 'admin'); sign-up never makes one.
// Two levels (admin-dashboard-spec.md A10): 'admin' and 'owner'. Owner-only work is also checked
// in the database (assert_owner), so these helpers are a convenience, not the gate.
import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { homeFor } from "@/lib/auth";

export type AdminLevel = "admin" | "owner";

async function whoAmI() {
  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user || user.is_anonymous) return { user: null, profile: null };
  const { data: profile } = await sb.from("profiles").select("role, admin_level").eq("id", user.id).single();
  return { user, profile: profile as { role?: string; admin_level?: string | null } | null };
}

const levelOf = (p: { admin_level?: string | null } | null): AdminLevel => (p?.admin_level === "owner" ? "owner" : "admin");

// cache(): the admin layout and the page both call this; one auth check per request.
export const requireAdmin = cache(async (): Promise<{ userId: string; level: AdminLevel; isOwner: boolean }> => {
  const { user, profile } = await whoAmI();
  if (!user) redirect("/signin");
  if (profile?.role !== "admin") redirect(homeFor(profile?.role));
  const level = levelOf(profile);
  return { userId: user.id, level, isOwner: level === "owner" };
});

/** Owner-only pages (Team, nudge templates). Admins go back to the admin home. */
export async function requireOwner() {
  const me = await requireAdmin();
  if (!me.isOwner) redirect("/admin");
  return me;
}

/** Same check for server actions, which answer with an error instead of redirecting. */
export async function adminOrError(): Promise<
  { error: string; userId?: undefined; level?: undefined } | { error?: undefined; userId: string; level: AdminLevel }
> {
  const { user, profile } = await whoAmI();
  if (!user) return { error: "Please sign in." };
  if (profile?.role !== "admin") return { error: "This is for Knotly admins." };
  return { userId: user.id, level: levelOf(profile) };
}
