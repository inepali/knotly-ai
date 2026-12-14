"use server";
// Server actions for the admin dashboard (admin-dashboard-spec.md): assignment, meetings, notes,
// nudges, wallet adjustments with the $20 admin limit, owner approvals, team and templates.
// Each re-checks the admin; the database functions check again (assert_admin / assert_owner).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Resend } from "resend";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { adminOrError } from "@/lib/admin-session";
import { siteUrl } from "@/lib/site";
import { adminRevokeVerification } from "@/lib/actions/verification";
import { grantFounder } from "@/lib/founders";
import { applyFounderCoverageDiscount, grantMetroArea } from "@/lib/actions/coverage-areas";
import { coverageStripe } from "@/lib/stripe";
import { loadSetting, loadVendors } from "@/lib/admin/data";
import { NUDGE_BULK_MAX, NUDGE_FROM, firstNameOf, mayNudge, renderNudge, templateFor, unsubscribeToken, NUDGE_STEPS } from "@/lib/admin/nudges";
import { STEPS, type StepKey } from "@/lib/admin/onboarding";
import { fromEtLocalInput } from "@/lib/admin/time";
import { notify } from "@/lib/email";
import {
  decideCategoryRequest,
  releaseVendorCategory,
  type DecideCategoryRequestInput,
  type ReleaseVendorCategoryInput,
} from "@/lib/actions/category-lock";

type Result<T = unknown> = { ok: true; data?: T } | { ok: false; error: string };
const Uuid = z.string().uuid();
const fail = (error: string): Result<never> => ({ ok: false, error });
const dbError = (m: string) => fail(m.replace(/^.*?:\s(?=[A-Z])/, ""));
const ADMIN_LIMIT_CENTS = 2000;

async function me() {
  const m = await adminOrError();
  return m.error !== undefined ? null : m;
}

// Assignment ----------------------------------------------------------------------------------------

const TargetType = z.enum(["meeting", "identity_review", "followup", "approval", "category_request"]);

export async function takeAction(type: string, id: string): Promise<Result<{ mine: boolean; adminId: string }>> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const t = TargetType.safeParse(type);
  if (!t.success || !id || id.length > 80) return fail("Not found.");
  const { data, error } = await db.rpc("admin_take", { p_admin: m.userId, p_type: t.data, p_id: id });
  if (error) return dbError(error.message);
  const row = (data as { admin_id: string; mine: boolean }[] | null)?.[0];
  revalidatePath("/admin", "layout");
  return { ok: true, data: { mine: !!row?.mine, adminId: row?.admin_id ?? "" } };
}

export async function assignAction(type: string, id: string, to: string | null): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const t = TargetType.safeParse(type);
  if (!t.success || !id || id.length > 80) return fail("Not found.");
  if (to !== null && !Uuid.safeParse(to).success) return fail("Pick an admin.");
  const { error } = await db.rpc("admin_assign", { p_admin: m.userId, p_type: t.data, p_id: id, p_to: to });
  if (error) return dbError(error.message);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// Meetings ------------------------------------------------------------------------------------------

const MeetUrl = z
  .string()
  .trim()
  .regex(/^https:\/\/meet\.google\.com\/[a-z0-9-]+$/, "Paste the Google Meet link (https://meet.google.com/…).")
  .or(z.literal(""));
const ScheduleInput = z.object({
  meetingId: Uuid,
  at: z.string(), // datetime-local, Eastern time
  duration: z.coerce.number().int().min(5).max(180).default(15),
  meetUrl: MeetUrl.default(""),
  hostId: Uuid.nullable().default(null),
});

export async function scheduleMeetingAction(input: z.input<typeof ScheduleInput>): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const p = ScheduleInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form.");
  const at = fromEtLocalInput(p.data.at);
  if (!at) return fail("Enter the call time.");
  const { error } = await db.rpc("admin_schedule_meeting", {
    p_admin: m.userId,
    p_meeting: p.data.meetingId,
    p_at: at.toISOString(),
    p_duration: p.data.duration,
    p_meet_url: p.data.meetUrl || null,
    p_host: p.data.hostId,
  });
  if (error) return dbError(error.message);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

const CloseInput = z.object({ meetingId: Uuid, status: z.enum(["no_show", "cancelled"]), notes: z.string().max(2000).default("") });

export async function closeMeetingAction(input: z.input<typeof CloseInput>): Promise<Result<{ noShows: number }>> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const p = CloseInput.safeParse(input);
  if (!p.success) return fail("Check the form.");
  const { data, error } = await db.rpc("admin_close_meeting", {
    p_admin: m.userId,
    p_meeting: p.data.meetingId,
    p_status: p.data.status,
    p_notes: p.data.notes,
  });
  if (error) return dbError(error.message);
  if (p.data.status === "no_show") await sendRebookEmail(p.data.meetingId).catch((e) => console.error("[admin] rebook email", e));
  revalidatePath("/admin", "layout");
  return { ok: true, data: { noShows: typeof data === "number" ? data : 0 } };
}

/** "We missed you" with the booking link — from Knotly (A8). */
async function sendRebookEmail(meetingId: string) {
  const { data: mt } = await db.from("admin_meetings").select("vendor_id").eq("id", meetingId).maybeSingle();
  if (!mt) return;
  const [{ data: p }, { data: v }, booking] = await Promise.all([
    db.from("profiles").select("email, full_name").eq("id", mt.vendor_id).maybeSingle(),
    db.from("vendors").select("business_name").eq("id", mt.vendor_id).maybeSingle(),
    loadSetting("verification_booking_url"),
  ]);
  if (!p?.email) return;
  const name = firstNameOf(p.full_name, v?.business_name ?? null);
  const link = `${siteUrl()}/vendor/dashboard/account#verification`;
  await sendFromKnotly({
    to: p.email,
    subject: "We missed you on your Knotly owner call",
    text: `Hi ${name},\n\nWe didn't catch you on your owner call. No problem — book another time that suits you${booking ? `: ${booking}` : ""}.\nThen click "I've booked" on your verification page: ${link}\n\n— The Knotly team`,
  });
}

// Notes ---------------------------------------------------------------------------------------------

export async function addNoteAction(vendorId: string, body: string): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  if (!Uuid.safeParse(vendorId).success) return fail("Vendor not found.");
  const text = body.trim().slice(0, 4000);
  if (!text) return fail("Write a note.");
  const { error } = await db.rpc("admin_add_note", { p_admin: m.userId, p_vendor: vendorId, p_body: text });
  if (error) return dbError(error.message);
  revalidatePath(`/admin/vendors/${vendorId}`);
  return { ok: true };
}

// Nudges (A8) ---------------------------------------------------------------------------------------

const NudgeInput = z.object({
  vendorIds: z.array(Uuid).min(1).max(NUDGE_BULK_MAX),
  step: z.string().optional(), // default: each vendor's current step
  subject: z.string().max(200).optional(), // one-off edit before sending
  body: z.string().max(4000).optional(),
});

async function sendFromKnotly(o: { to: string; subject: string; text: string; html?: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  const resend = new Resend(key);
  return resend.emails.send({
    from: process.env.NUDGE_EMAIL_FROM || NUDGE_FROM,
    to: process.env.DEV_EMAIL_TO ?? o.to, // safety net while testing (same as src/lib/email.ts)
    replyTo: process.env.SUPPORT_EMAIL || undefined, // Help Scout mailbox (A5)
    subject: o.subject,
    text: o.text,
    ...(o.html ? { html: o.html } : {}),
  });
}

export async function sendNudgesAction(input: z.input<typeof NudgeInput>): Promise<Result<{ sent: number; skipped: number; reasons: string[] }>> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const p = NudgeInput.safeParse(input);
  if (!p.success) return fail(`Pick 1–${NUDGE_BULK_MAX} vendors.`);
  const secret = process.env.EMAIL_LINK_SECRET;
  if (!secret) return fail("Nudges are off until EMAIL_LINK_SECRET is set (it signs the unsubscribe link).");

  const site = siteUrl();
  const reasons: string[] = [];
  let sent = 0;
  for (const vendorId of p.data.vendorIds) {
    const { progress } = await loadVendors(m.userId, { vendorId, record: false });
    const v = progress[0];
    const label = v?.row.business_name || v?.row.email || vendorId;
    if (!v || !v.row.email) {
      reasons.push(`${label}: no email`);
      continue;
    }
    if (!mayNudge({ isTest: v.row.is_test, env: process.env.VERCEL_ENV })) {
      reasons.push(`${label}: test vendor`);
      continue;
    }
    const step = (p.data.step && NUDGE_STEPS.includes(p.data.step as StepKey) ? p.data.step : v.currentStep) as StepKey | null;
    const stored = step ? await loadSetting(`nudge_template:${step}`) : null;
    const base = step ? templateFor(step, stored) : null;
    if (!step || !base) {
      reasons.push(`${label}: nothing to nudge about`);
      continue;
    }
    const t = { ...base, subject: p.data.subject?.trim() || base.subject, body: p.data.body?.trim() || base.body };
    const { data: nudgeId, error } = await db.rpc("admin_reserve_nudge", { p_admin: m.userId, p_vendor: vendorId, p_step: step });
    if (error) {
      reasons.push(`${label}: ${error.message}`);
      continue;
    }
    if (nudgeId === null) {
      reasons.push(`${label}: nudged in the last 5 days, 4 already sent, or unsubscribed`);
      continue;
    }
    const mail = renderNudge(
      t,
      {
        firstName: firstNameOf(v.row.full_name, v.row.business_name),
        business: v.row.business_name || "your business",
        nextStep: v.nextStep?.label ?? "finish your profile",
        readiness: v.readiness,
      },
      { site, unsubscribe: `${site}/api/unsubscribe/onboarding?u=${vendorId}&t=${unsubscribeToken(vendorId, secret)}` }
    );
    try {
      const r = await sendFromKnotly({ to: v.row.email, subject: mail.subject, text: mail.text, html: mail.html });
      if (r.error) throw new Error(r.error.message);
      await db.from("nudge_sends").update({ resend_id: r.data?.id ?? "sent" }).eq("id", nudgeId);
      sent++;
    } catch (e) {
      await db.rpc("admin_release_nudge", { p_admin: m.userId, p_nudge: nudgeId });
      reasons.push(`${label}: email failed (${(e as Error).message})`);
    }
  }
  revalidatePath("/admin", "layout");
  return { ok: true, data: { sent, skipped: p.data.vendorIds.length - sent, reasons } };
}

// Wallet and owner-only actions (A10) ---------------------------------------------------------------

const WalletInput = z.object({
  vendorId: Uuid,
  cents: z.number().int().refine((c) => c !== 0 && Math.abs(c) <= 1_000_000, "Enter an amount."),
  note: z.string().trim().min(3, "Give a reason.").max(500),
});

export async function walletAdjustAction(input: z.input<typeof WalletInput>): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const p = WalletInput.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the form.");
  if (m.level !== "owner" && Math.abs(p.data.cents) > ADMIN_LIMIT_CENTS)
    return fail("Adjustments over $20 need an owner. Use Request owner approval.");
  const { error } = await db.rpc("admin_wallet_adjust", {
    p_admin: m.userId,
    p_vendor: p.data.vendorId,
    p_cents: p.data.cents,
    p_note: p.data.note,
    p_approved_by: null,
  });
  if (error) return dbError(error.message);
  revalidatePath(`/admin/vendors/${p.data.vendorId}`);
  return { ok: true };
}

export async function setTestVendorAction(vendorId: string, isTest: boolean, reason: string): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  if (m.level !== "owner") return fail("Only an owner can change this. Use Request owner approval.");
  if (!Uuid.safeParse(vendorId).success || reason.trim().length < 3) return fail("Give a reason.");
  const { error } = await db.rpc("owner_set_test_vendor", { p_admin: m.userId, p_vendor: vendorId, p_is_test: isTest, p_reason: reason.trim(), p_approved_by: null });
  if (error) return dbError(error.message);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// Founder Member (founder-vendors-spec.md v2): owners and admins grant it directly. Permanent;
// the database checks verified referrals, spots and test vendors, and pays the bonus.
export async function grantFounderAction(vendorId: string, reason: string): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const r = await grantFounder(db, m.userId, { vendorId, reason });
  if (!r.ok) return fail(r.error);
  // Founder discount on coverage areas they already pay for, from the next invoice
  // (vendor-coverage-areas-spec.md §4). Never blocks the grant.
  await applyFounderCoverageDiscount(db, vendorId, { stripe: coverageStripe }).catch((e) =>
    console.error("[founder] coverage discount", vendorId, e instanceof Error ? e.message : e)
  );
  revalidatePath("/admin", "layout");
  revalidatePath("/vendor/dashboard", "layout");
  revalidatePath("/wedding-vendors", "layout");
  return { ok: true };
}

export async function ownerRevokeAction(vendorId: string, reason: string): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  if (m.level !== "owner") return fail("Only an owner can revoke verification. Use Request owner approval.");
  return runRevoke(m.userId, vendorId, reason, null);
}

async function runRevoke(adminId: string, vendorId: string, reason: string, approvedBy: string | null): Promise<Result> {
  const r = await adminRevokeVerification(db, adminId, { vendorId, reason });
  if (!r.ok) return fail(r.error);
  await db.rpc("admin_log", {
    p_admin: adminId,
    p_action: "revoke_verification",
    p_target_type: "vendor",
    p_target_id: vendorId,
    p_reason: reason,
    p_before: null,
    p_after: null,
    p_approved_by: approvedBy,
  });
  revalidatePath("/admin", "layout");
  return { ok: true };
}

const RequestInput = z.discriminatedUnion("action", [
  z.object({ action: z.literal("wallet_adjust"), vendorId: Uuid, cents: z.number().int().refine((c) => c !== 0), reason: z.string().trim().min(3).max(1000) }),
  z.object({ action: z.literal("revoke_verification"), vendorId: Uuid, reason: z.string().trim().min(3).max(1000) }),
  z.object({ action: z.literal("set_test_vendor"), vendorId: Uuid, isTest: z.boolean(), reason: z.string().trim().min(3).max(1000) }),
]);

export async function requestApprovalAction(input: z.input<typeof RequestInput>): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const p = RequestInput.safeParse(input);
  if (!p.success) return fail("Give a reason (3+ characters).");
  const payload =
    p.data.action === "wallet_adjust" ? { cents: p.data.cents } : p.data.action === "set_test_vendor" ? { is_test: p.data.isTest } : {};
  const { error } = await db.rpc("admin_request_approval", {
    p_admin: m.userId,
    p_action: p.data.action,
    p_vendor: p.data.vendorId,
    p_payload: payload,
    p_reason: p.data.reason,
  });
  if (error) return dbError(error.message);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** An owner approves (and the action runs once, recorded with both names) or rejects. */
export async function decideApprovalAction(requestId: string, approve: boolean, note: string): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  if (m.level !== "owner") return fail("Only an owner can decide.");
  if (!Uuid.safeParse(requestId).success) return fail("Request not found.");
  const { data, error } = await db.rpc("owner_decide_approval", { p_owner: m.userId, p_request: requestId, p_approve: approve, p_note: note });
  if (error) return dbError(error.message);
  const req = (data as { id: string; action: string; vendor_id: string; requested_by: string; payload: Record<string, unknown>; reason: string }[] | null)?.[0];
  if (!req) return fail("Someone already decided this one.");
  if (approve) {
    let r: Result;
    if (req.action === "wallet_adjust") {
      const { error: e } = await db.rpc("admin_wallet_adjust", {
        p_admin: req.requested_by,
        p_vendor: req.vendor_id,
        p_cents: Number(req.payload.cents),
        p_note: req.reason,
        p_approved_by: m.userId,
      });
      r = e ? dbError(e.message) : { ok: true };
    } else if (req.action === "set_test_vendor") {
      const { error: e } = await db.rpc("owner_set_test_vendor", {
        p_admin: req.requested_by,
        p_vendor: req.vendor_id,
        p_is_test: !!req.payload.is_test,
        p_reason: req.reason,
        p_approved_by: m.userId,
      });
      r = e ? dbError(e.message) : { ok: true };
    } else {
      r = await runRevoke(m.userId, req.vendor_id, req.reason, m.userId);
    }
    if (!r.ok) {
      await db.rpc("owner_mark_approval_failed", { p_owner: m.userId, p_request: req.id, p_error: r.error });
      revalidatePath("/admin", "layout");
      return fail(`Approved, but it didn't go through: ${r.error}`);
    }
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// Team (owner only) ---------------------------------------------------------------------------------

export async function addAdminAction(email: string, level: string): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  if (m.level !== "owner") return fail("Only an owner can manage the team.");
  const e = z.string().trim().email().safeParse(email);
  if (!e.success || !["admin", "owner"].includes(level)) return fail("Enter their email and a level.");
  const { error } = await db.rpc("owner_add_admin", { p_owner: m.userId, p_email: e.data, p_level: level });
  if (error) return dbError(error.message);
  revalidatePath("/admin/team");
  return { ok: true };
}

export async function setAdminLevelAction(targetId: string, level: "admin" | "owner" | "removed"): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  if (m.level !== "owner") return fail("Only an owner can manage the team.");
  if (!Uuid.safeParse(targetId).success || !["admin", "owner", "removed"].includes(level)) return fail("Not found.");
  const { error } = await db.rpc("owner_set_admin", { p_owner: m.userId, p_target: targetId, p_level: level });
  if (error) return dbError(error.message);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function setDigestOptOutAction(optOut: boolean): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const { error } = await db.rpc("admin_set_digest", { p_admin: m.userId, p_opt_out: optOut });
  if (error) return dbError(error.message);
  revalidatePath("/admin/team");
  return { ok: true };
}

// Nudge templates (owner only) ----------------------------------------------------------------------

export async function saveNudgeTemplateAction(step: string, value: { subject: string; body: string; cta: string } | null): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  if (m.level !== "owner") return fail("Only an owner can edit templates.");
  if (!STEPS.some((s) => s.key === step) || !NUDGE_STEPS.includes(step as StepKey)) return fail("Unknown step.");
  const v = value
    ? z.object({ subject: z.string().trim().min(3).max(200), body: z.string().trim().min(10).max(4000), cta: z.string().trim().min(2).max(60) }).safeParse(value)
    : null;
  if (v && !v.success) return fail("Subject, text and button label are needed.");
  const { error } = await db.rpc("owner_set_nudge_template", { p_owner: m.userId, p_step: step, p_value: v ? JSON.stringify(v.data) : null });
  if (error) return dbError(error.message);
  revalidatePath("/admin/nudges");
  return { ok: true };
}

// Category change requests (vendor-category-lock-spec.md §4). Admin level: no money moves.

export async function decideCategoryRequestAction(input: DecideCategoryRequestInput): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const r = await decideCategoryRequest(db, m.userId, input, { send: notify, siteUrl: siteUrl() });
  if (!r.ok) return fail(r.error);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function releaseVendorCategoryAction(input: ReleaseVendorCategoryInput): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  const r = await releaseVendorCategory(db, m.userId, input, { send: notify, siteUrl: siteUrl() });
  if (!r.ok) return fail(r.error);
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// Coverage areas (vendor-coverage-areas-spec.md §3): an owner can include a metro area for free.
export async function grantCoverageAreaAction(vendorId: string, metroSlug: string, note: string): Promise<Result> {
  const m = await me();
  if (!m) return fail("This is for Knotly admins.");
  if (m.level !== "owner") return fail("Only an owner can grant a free coverage area.");
  const r = await grantMetroArea(db, m.userId, { vendorId, metroSlug, note });
  if (!r.ok) return fail(r.error);
  revalidatePath("/admin", "layout");
  revalidatePath("/vendor/dashboard/business");
  revalidatePath("/wedding-vendors", "layout");
  return { ok: true };
}
