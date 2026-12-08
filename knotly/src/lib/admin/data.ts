// src/lib/admin/data.ts — loads for the admin pages (admin-dashboard-spec.md). Server only: every
// call goes through a database function that checks the admin again (assert_admin).
import "server-only";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { newSteps, progressOf, type OnboardingEvent, type VendorFactsRow, type VendorProgress } from "./onboarding";

export type QueueRow = { item: string; total: number; unassigned: number; mine: number; oldest_at: string | null; red: boolean };
export type TeamMember = {
  id: string;
  full_name: string | null;
  email: string | null;
  admin_level: "admin" | "owner";
  digest_opt_out: boolean;
  last_sign_in_at: string | null;
};
export type MeetingRow = {
  id: string;
  vendor_id: string;
  business_name: string | null;
  vendor_email: string | null;
  type: string;
  status: "requested" | "scheduled" | "completed" | "no_show" | "cancelled";
  requested_at: string;
  scheduled_at: string | null;
  duration_min: number;
  meet_url: string | null;
  host_admin_id: string | null;
  host_name: string | null;
  assignee_id: string | null;
  outcome_notes: string | null;
  completed_at: string | null;
  in_launch_area: boolean;
  is_test: boolean;
};
export type Assignment = { target_type: string; target_id: string; admin_id: string; assigned_at: string };

function must<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return (r.data ?? ([] as unknown)) as T;
}

/**
 * Every vendor account with its progress. Also records steps seen for the first time
 * (vendor_onboarding_events), so funnel timings build up as the team uses the dashboard and as the
 * nightly digest runs.
 */
export async function loadVendors(adminId: string, opts: { vendorId?: string; record?: boolean } = {}) {
  const [facts, events] = await Promise.all([
    db.rpc("admin_vendor_facts", { p_admin: adminId, p_vendor: opts.vendorId ?? null }).then((r) => must<VendorFactsRow[]>(r, "vendors")),
    loadEvents(opts.vendorId),
  ]);
  const progress: VendorProgress[] = facts.map(progressOf);
  if (opts.record !== false) {
    const fresh = newSteps(progress, events);
    if (fresh.length) {
      const { error } = await db.rpc("admin_record_onboarding_steps", { p_admin: adminId, p_steps: fresh });
      if (error) console.error("[admin] record steps", error.message);
      else {
        const now = new Date().toISOString();
        for (const f of fresh) events.push({ vendor_id: f.vendor_id, step: f.step, at: f.at ?? now, source: f.at ? "record" : "sync" });
      }
    }
  }
  return { progress, events };
}

async function loadEvents(vendorId?: string): Promise<OnboardingEvent[]> {
  let q = db.from("vendor_onboarding_events").select("vendor_id, step, at, source").limit(20000);
  if (vendorId) q = q.eq("vendor_id", vendorId);
  return must<OnboardingEvent[]>(await q, "onboarding events");
}

export async function loadQueue(adminId: string, includeTest: boolean) {
  return must<QueueRow[]>(await db.rpc("admin_queue_counts", { p_admin: adminId, p_include_test: includeTest }), "queue");
}

export async function loadTeam(adminId: string) {
  return must<TeamMember[]>(await db.rpc("admin_team", { p_admin: adminId }), "team");
}

export async function loadMeetings(adminId: string, vendorId?: string) {
  return must<MeetingRow[]>(await db.rpc("admin_meeting_list", { p_admin: adminId, p_vendor: vendorId ?? null }), "meetings");
}

export async function loadAssignments(types?: string[]) {
  let q = db.from("admin_assignments").select("target_type, target_id, admin_id, assigned_at");
  if (types?.length) q = q.in("target_type", types);
  return must<Assignment[]>(await q, "assignments");
}

export async function loadMoney(adminId: string, from: Date, to: Date, includeTest: boolean) {
  const r = await db.rpc("admin_money_summary", {
    p_admin: adminId,
    p_from: from.toISOString(),
    p_to: to.toISOString(),
    p_include_test: includeTest,
  });
  const row = must<Record<string, number>[]>(r, "money")[0] ?? {};
  return {
    topupCents: Number(row.topup_cents ?? 0),
    leadFeeCents: Number(row.lead_fee_cents ?? 0),
    leadCreditCents: Number(row.lead_credit_cents ?? 0),
    promoCents: Number(row.promo_cents ?? 0),
    waActive: Number(row.wa_active ?? 0),
    waTrialing: Number(row.wa_trialing ?? 0),
    waitlistCouples: Number(row.waitlist_couples ?? 0),
    waitlistVendors: Number(row.waitlist_vendors ?? 0),
  };
}

export async function loadSetting(key: string) {
  const { data } = await db.from("app_settings").select("value").eq("key", key).maybeSingle();
  return (data?.value as string | undefined) ?? null;
}

export async function loadSettingsByPrefix(prefix: string) {
  const { data } = await db.from("app_settings").select("key, value").like("key", `${prefix}%`);
  return new Map(((data ?? []) as { key: string; value: string }[]).map((r) => [r.key.slice(prefix.length), r.value]));
}

/** Map of admin id → display name, for "Jordan took this". */
export const nameMap = (team: TeamMember[]) => new Map(team.map((t) => [t.id, t.full_name || t.email || "Admin"]));

/** Environment pill: PROD on Vercel production, PREVIEW on previews, DEV locally. */
export function envLabel(env = process.env.VERCEL_ENV): "PROD" | "PREVIEW" | "DEV" {
  return env === "production" ? "PROD" : env === "preview" ? "PREVIEW" : "DEV";
}
