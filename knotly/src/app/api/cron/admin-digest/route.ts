// src/app/api/cron/admin-digest/route.ts — the admin digest (admin-dashboard-spec.md §11, A6): one
// email per admin each morning with their own items and the team's queue. Scheduled in vercel.json
// at 13:30 UTC (8:30 AM EST; 9:30 AM during daylight time — Vercel cron runs in UTC). Also records
// onboarding steps seen for the first time, so funnel timings are accurate to about a day.
// Vercel Cron sends Authorization: Bearer $CRON_SECRET.
import { Resend } from "resend";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { siteUrl } from "@/lib/site";
import { loadAssignments, loadMeetings, loadQueue, loadTeam, loadVendors } from "@/lib/admin/data";
import { kpis, stuckVendors } from "@/lib/admin/onboarding";
import { needCards } from "@/lib/admin/needs";
import { buildDigest } from "@/lib/admin/digest";
import { addDays, etDayKey, etMidnight } from "@/lib/admin/time";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  // Database functions need an admin to act as: the first owner.
  const { data: owner } = await db.from("profiles").select("id").eq("role", "admin").eq("admin_level", "owner").limit(1).maybeSingle();
  if (!owner) return Response.json({ sent: 0, note: "no owner" });
  const actor = owner.id as string;

  const now = new Date();
  const today = etDayKey(now);
  const yesterday = { from: etMidnight(addDays(today, -1)), to: etMidnight(today) };
  const [{ progress: all, events }, team, meetings, assignments] = await Promise.all([
    loadVendors(actor), // records new steps too
    loadTeam(actor),
    loadMeetings(actor),
    loadAssignments(),
  ]);
  const progress = all.filter((p) => !p.row.is_test);
  const k = kpis(progress, events, yesterday);
  const followups = new Map(assignments.filter((a) => a.target_type === "followup").map((a) => [a.target_id, a.admin_id]));
  const stuck = stuckVendors(progress, now);

  const key = process.env.RESEND_API_KEY;
  if (!key) return new Response("RESEND_API_KEY is not set", { status: 500 });
  const resend = new Resend(key);
  const site = siteUrl();
  let sent = 0;
  const errors: string[] = [];
  for (const a of team) {
    if (a.digest_opt_out || !a.email) continue;
    const queue = await loadQueue(a.id, false);
    const needs = needCards(queue, {
      total: stuck.length,
      unassigned: stuck.filter((p) => !followups.has(p.row.vendor_id)).length,
      mine: stuck.filter((p) => followups.get(p.row.vendor_id) === a.id).length,
      oldestAt: stuck[0]?.row.signed_up_at ?? null,
      red: stuck.some((p) => p.row.signed_up_at && now.getTime() - new Date(p.row.signed_up_at).getTime() > 14 * 86_400_000),
    });
    const myCalls = meetings
      .filter((m) => m.status === "scheduled" && m.host_admin_id === a.id && m.scheduled_at && etDayKey(new Date(m.scheduled_at)) === today && !m.is_test)
      .map((m) => ({ business: m.business_name || "a vendor", at: m.scheduled_at }));
    const digest = buildDigest({
      adminName: (a.full_name || a.email || "there").split(/\s+/)[0]!,
      isOwner: a.admin_level === "owner",
      site,
      myCalls,
      myAssigned: assignments.filter((x) => x.admin_id === a.id).length,
      team: { signups: k.signups, activated: k.activated, verified: k.verified },
      needs,
    });
    if (!digest) continue;
    const r = await resend.emails.send({
      from: process.env.EMAIL_FROM!,
      to: process.env.DEV_EMAIL_TO ?? a.email,
      subject: digest.subject,
      html: digest.html,
      text: digest.text,
    });
    if (r.error) errors.push(`${a.email}: ${r.error.message}`);
    else sent++;
  }
  if (errors.length) console.error("[cron/admin-digest]", errors.join("; "));
  return Response.json({ sent, errors: errors.length });
}
