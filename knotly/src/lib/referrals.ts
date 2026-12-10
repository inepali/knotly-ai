// src/lib/referrals.ts — vendor referrals (vendor-referrals-verification-spec.md, part 2): the
// Referrals page data, typing in a code, and the reward emails. Credits are paid in the database
// (grant_referral_rewards) the moment the referred vendor becomes Verified.
import { z } from "zod";
import { fail, ok, type Sb } from "@/lib/actions/result";

/** Built-in default for the referral reward; the live amount is pricing_config.referral_credit_cents (Admin → Pricing). */
export const REFERRAL_CREDIT_CENTS = 2000;
export const REFERRAL_CAP_PER_YEAR = 10;
export const REFERRAL_DAYS = 90;
export const REFERRAL_COOKIE = "knotly_ref";
export const REFERRAL_COOKIE_DAYS = 30;

export const ReferralCode = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase())
  .pipe(z.string().regex(/^[A-Z2-9]{4,10}$/, "That doesn't look like a Knotly referral code."));

export type ReferralRow = {
  my_code: string | null;
  referred_by: string | null;
  referred_by_status: string | null;
  referred_vendor: string | null;
  status: "pending" | "rewarded" | "expired" | "capped" | "blocked" | "reversed" | null;
  created_at: string | null;
  expires_at: string | null;
  rewarded_at: string | null;
  referrer_amount_cents: number | null;
  call_done: boolean;
  has_client_review: boolean | null;
  business_approved: boolean;
};

export type Invitee = {
  name: string;
  status: NonNullable<ReferralRow["status"]>;
  joined: string;
  expiresAt: string | null;
  rewardedAt: string | null;
  steps: { call: boolean; review: boolean; business: boolean };
  creditedCents: number;
};

/** One row per invitee comes back; the vendor's own code and "referred by" repeat on every row. */
export function shapeOverview(rows: ReferralRow[]) {
  const first = rows[0];
  const invitees: Invitee[] = rows
    .filter((r) => r.referred_vendor && r.status)
    .map((r) => ({
      name: r.referred_vendor!,
      status: r.status!,
      joined: r.created_at!,
      expiresAt: r.expires_at,
      rewardedAt: r.rewarded_at,
      steps: { call: r.call_done, review: !!r.has_client_review, business: r.business_approved },
      creditedCents: r.referrer_amount_cents ?? 0,
    }));
  const year = new Date().getFullYear();
  const paidThisYear = invitees.filter((i) => i.status === "rewarded" && i.rewardedAt && new Date(i.rewardedAt).getFullYear() === year).length;
  return {
    code: first?.my_code ?? null,
    referredBy: first?.referred_by ? { name: first.referred_by, status: first.referred_by_status } : null,
    invitees,
    earnedCents: invitees.reduce((s, i) => s + (i.status === "rewarded" ? i.creditedCents : 0), 0),
    paidThisYear,
    capReached: paidThisYear >= REFERRAL_CAP_PER_YEAR,
  };
}

export async function getReferralOverview(sb: Sb) {
  const { data, error } = await sb.rpc("vendor_referral_overview");
  if (error) return fail(error.message);
  return ok(shapeOverview((data ?? []) as ReferralRow[]));
}

export async function applyReferralCode(sb: Sb, input: unknown) {
  const p = ReferralCode.safeParse(input);
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Check the code.");
  const { data, error } = await sb.rpc("vendor_apply_referral_code", { p_code: p.data });
  if (error) return fail(error.message);
  return data === "ok" ? ok(true) : fail(String(data));
}

/** Days between a vendor's own code changes (vendor_set_referral_code enforces it). */
export const REFERRAL_CODE_CHANGE_DAYS = 30;

const CODE_RULES = "Use 4 to 10 capital letters and numbers 2–9 (no 0 or 1).";

/** "Edit code": the vendor picks their own code. Old codes keep working (referral_code_aliases). */
export async function setReferralCode(sb: Sb, input: unknown) {
  const p = ReferralCode.safeParse(input);
  if (!p.success) return fail(CODE_RULES);
  const { data, error } = await sb.rpc("vendor_set_referral_code", { p_code: p.data });
  if (error) return fail(error.message);
  return data === "ok" ? ok(p.data) : fail(String(data));
}

/** When the vendor may change their code again, or null when they can now. */
export function nextCodeChange(changedAt: string | null, now = new Date()): Date | null {
  if (!changedAt) return null;
  const next = new Date(new Date(changedAt).getTime() + REFERRAL_CODE_CHANGE_DAYS * 86_400_000);
  return next > now ? next : null;
}

export function joinUrl(base: string, code: string) {
  return `${base.replace(/\/$/, "")}/join?ref=${encodeURIComponent(code)}`;
}

export function shareMessage(business: string, url: string, rewardCents: number = REFERRAL_CREDIT_CENTS) {
  return `I list ${business} on Knotly, where couples post their wedding and the right vendors come to them. Join with my link and we both get ${usd(rewardCents)} in credit once you're verified: ${url}`;
}

const usd = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;

/** The email each side gets when a referral pays out. */
export function rewardEmails(o: {
  referrerName: string;
  referredName: string;
  referrerCents: number;
  referredCents: number;
  capped: boolean;
  link: string;
}) {
  const toReferrer = o.capped
    ? {
        subject: `${o.referredName} is verified on Knotly`,
        text: `${o.referredName}, the vendor you referred, is now verified. You've reached this year's limit of ${REFERRAL_CAP_PER_YEAR} paid referrals, so no credit this time. Thank you for growing Knotly!\n\n${o.link}`,
      }
    : {
        subject: `You earned ${usd(o.referrerCents)} in Knotly credit`,
        text: `${o.referredName}, the vendor you referred, is now verified, so ${usd(o.referrerCents)} is in your Knotly balance. Thank you!\n\nRefer another vendor: ${o.link}`,
      };
  const toReferred =
    o.referredCents > 0
      ? {
          subject: `You're verified, and ${usd(o.referredCents)} is in your Knotly balance`,
          text: `Congratulations, ${o.referredName} is now verified on Knotly. Because ${o.referrerName} referred you, we added ${usd(o.referredCents)} in credit, on top of your signup credit.\n\n${o.link}`,
        }
      : null;
  return { toReferrer, toReferred };
}
