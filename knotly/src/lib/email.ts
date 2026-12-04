// src/lib/email.ts
import "server-only";
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);
const esc = (s: string) =>
  s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!)
  );

// Notification for a new message in a Knotly conversation (either direction).
// The message itself lives in the Knotly inbox; this email just points there.
export async function sendMessageEmail(o: {
  to: string;
  recipientName: string;
  intro: string; // e.g. "A couple on Knotly sent you an inquiry:"
  subject: string;
  body: string;
  link: string;
}) {
  return resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to: process.env.DEV_EMAIL_TO ?? o.to, // safety net while testing
    subject: o.subject,
    html: `<p>Hi ${esc(o.recipientName)},</p><p>${esc(o.intro)}</p>
      <blockquote style="border-left:3px solid #ddd;padding-left:12px">${esc(
        o.body
      ).replace(/\n/g, "<br>")}</blockquote>
      <p><a href="${o.link}">Open in your Knotly inbox</a></p>`,
  });
}

export async function notify(
  to: string,
  subject: string,
  text: string,
  link: string
) {
  return resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to: process.env.DEV_EMAIL_TO ?? to,
    subject,
    html: `<p>${esc(text)}</p><p><a href="${link}">Open Knotly</a></p>`,
  });
}

export function sendInquiryEmail(o: {
  to: string;
  vendorName: string;
  subject: string;
  body: string;
  link: string;
}) {
  return sendMessageEmail({
    to: o.to,
    recipientName: o.vendorName,
    intro: "A couple on Knotly sent you an inquiry:",
    subject: `New inquiry: ${o.subject}`,
    body: o.body,
    link: o.link,
  });
}

// Copy of an agent draft for the human vendor to review. Nothing has been sent to the
// couple; the vendor approves (or edits) it in Knotly and only then does it go out.
export async function sendDraftReviewEmail(o: {
  to: string;
  vendorName: string;
  coupleName: string;
  kind: string; // decision.responseType, e.g. "quote"
  subject: string;
  body: string;
  warnings: string[];
  link: string;
}) {
  const warnings = o.warnings.length
    ? `<p style="background:#fef3c7;padding:8px 12px;border-radius:6px"><strong>Check before approving:</strong><br>${o.warnings
        .map(esc)
        .join("<br>")}</p>`
    : "";
  return resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to: process.env.DEV_EMAIL_TO ?? o.to, // safety net while testing
    subject: `Review needed: ${o.kind === "quote" ? "estimate" : "reply"} to ${
      o.coupleName
    }`,
    html: `<p>Hi ${esc(o.vendorName)},</p>
      <p>Your Knotly assistant drafted this ${
        o.kind === "quote" ? "estimate" : "reply"
      } to <strong>${esc(
      o.coupleName
    )}</strong>. <strong>It has not been sent.</strong> Review it, edit if needed, and approve to send it.</p>
      ${warnings}
      <p style="margin:0"><strong>${esc(o.subject)}</strong></p>
      <blockquote style="border-left:3px solid #ddd;padding-left:12px;white-space:pre-wrap">${esc(
        o.body
      ).replace(/\n/g, "<br>")}</blockquote>
      <p><a href="${o.link}">Review and approve in Knotly</a></p>`,
  });
}

// RSVP reminder to a guest, with their household's personal link.
export async function sendRsvpReminder(to: string, subject: string, text: string, link: string) {
  return resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to: process.env.DEV_EMAIL_TO ?? to,
    subject,
    html: `<p>${esc(text)}</p><p><a href="${link}">RSVP now</a></p><p style="color:#888;font-size:12px">Sent by Knotly for the couple.</p>`,
  });
}

export type OutgoingEmail = { to: string; subject: string; html: string; text: string };

/** Send up to 100 emails in one Resend call. Returns one id (or null) per email, in order. */
export async function sendEmailBatch(emails: OutgoingEmail[]): Promise<{ ids: (string | null)[]; error?: string }> {
  if (!emails.length) return { ids: [] };
  const r = await resend.batch.send(
    emails.map((e) => ({
      from: process.env.EMAIL_FROM!,
      to: process.env.DEV_EMAIL_TO ?? e.to,
      subject: e.subject,
      html: e.html,
      text: e.text,
    }))
  );
  if (r.error) return { ids: emails.map(() => null), error: r.error.message };
  const list = ((r.data as unknown as { data?: { id: string }[] })?.data ?? []) as { id: string }[];
  return { ids: emails.map((_, i) => list[i]?.id ?? null) };
}

/** Send one email. Returns an error message instead of throwing. */
export async function sendOneEmail(e: OutgoingEmail): Promise<{ error?: string }> {
  try {
    const r = await resend.emails.send({
      from: process.env.EMAIL_FROM!,
      to: process.env.DEV_EMAIL_TO ?? e.to, // safety net while testing
      subject: e.subject,
      html: e.html,
      text: e.text,
    });
    return r.error ? { error: r.error.message } : {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "send failed" };
  }
}

/** Partner invite (couple-partner-access-spec.md). The link carries the one-time token. */
export async function sendPartnerInviteEmail(o: { to: string; link: string; inviterName: string; names: string | null }) {
  const who = esc(o.inviterName);
  const wedding = o.names ? ` for ${esc(o.names)}` : "";
  const r = await resend.emails.send({
    from: process.env.EMAIL_FROM!,
    to: process.env.DEV_EMAIL_TO ?? o.to,
    subject: `${o.inviterName} invited you to plan your wedding on Knotly`,
    html: `<p>Hi,</p><p>${who} invited you to plan the wedding${wedding} together on Knotly: guests, budget, vendors, timeline and everything else, in one place you both can use.</p>
<p><a href="${o.link}">Join your wedding</a></p>
<p style="color:#666;font-size:13px">The link works for 7 days, only for this email address. If you weren't expecting this, you can ignore it.</p>`,
  });
  return { error: r.error?.message };
}
