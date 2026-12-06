// src/lib/launch-area.ts — vendors based outside NC/SC (phased-launch-spec.md D10, D14, D15).
// They can sign up when their coverage reaches the Carolinas, but stay out of listings and can't
// answer couples until Verified. Their post leads wait as 'locked' threads and their public-page
// chat leads as 'held'. Once Verified, this releases them: post threads join the end of each
// couple's queue (and a wave runs), held chat leads are charged like any other lead.
import "server-only";
import { after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { advanceWaves } from "@/lib/actions/posting";
import { notify } from "@/lib/email";

export async function releaseLaunchAreaLeads(vendorId: string, deps = { db: supabaseAdmin, send: notify, wave: advanceWaves }) {
  const { data, error } = await deps.db.rpc("release_launch_area_leads", { p_vendor: vendorId });
  if (error) {
    console.error("[launch-area] release", error.message);
    return 0;
  }
  const projects = [...new Set(((data ?? []) as { project_id: string }[]).map((r) => r.project_id))];
  for (const p of projects) after(() => deps.wave(p));

  if (projects.length) {
    const { data: profile } = await deps.db.from("profiles").select("email").eq("id", vendorId).maybeSingle();
    const to = (profile as { email?: string | null } | null)?.email;
    if (to)
      await deps
        .send(
          to,
          "You're verified on Knotly",
          `You're verified. ${projects.length} couple${projects.length === 1 ? " is" : "s are"} waiting, and your assistant can answer them now.`,
          `${process.env.APP_URL ?? "https://www.knotly.net"}/vendor/dashboard/leads`
        )
        .catch((e) => console.error("[launch-area] email", e));
  }
  return projects.length;
}
