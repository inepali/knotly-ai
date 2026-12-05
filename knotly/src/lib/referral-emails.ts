// src/lib/referral-emails.ts — send the "you earned credit" emails for referrals that just paid out.
// Called after admin verification actions and by the nightly cron (which also catches rewards that
// happened when a client review arrived). Each referral is emailed once.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendOneEmail } from "@/lib/email";
import { siteUrl } from "@/lib/site";
import { rewardEmails } from "@/lib/referrals";

type Due = {
  referred_vendor_id: string;
  status: string;
  referrer_email: string | null;
  referrer_name: string;
  referred_email: string | null;
  referred_name: string;
  referrer_amount_cents: number;
  referred_amount_cents: number;
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const html = (text: string) => `<p>${esc(text).replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br>")}</p>`;

export async function sendReferralRewardEmails(): Promise<number> {
  const { data, error } = await supabaseAdmin.rpc("referral_rewards_to_email");
  if (error) {
    console.error("[referrals] due emails", error.message);
    return 0;
  }
  let sent = 0;
  for (const d of (data ?? []) as Due[]) {
    const m = rewardEmails({
      referrerName: d.referrer_name,
      referredName: d.referred_name,
      referrerCents: d.referrer_amount_cents,
      referredCents: d.referred_amount_cents,
      capped: d.status === "capped",
      link: `${siteUrl()}/vendor/dashboard/account#referrals`,
    });
    if (d.referrer_email) {
      const r = await sendOneEmail({ to: d.referrer_email, subject: m.toReferrer.subject, text: m.toReferrer.text, html: html(m.toReferrer.text) });
      if (r.error) console.error("[referrals] email referrer", r.error);
    }
    if (m.toReferred && d.referred_email) {
      const r = await sendOneEmail({ to: d.referred_email, subject: m.toReferred.subject, text: m.toReferred.text, html: html(m.toReferred.text) });
      if (r.error) console.error("[referrals] email referred", r.error);
    }
    await supabaseAdmin.from("vendor_referrals").update({ reward_email_sent_at: new Date().toISOString() }).eq("referred_vendor_id", d.referred_vendor_id);
    sent++;
  }
  return sent;
}
