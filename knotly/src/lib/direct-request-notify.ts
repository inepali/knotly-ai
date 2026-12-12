// src/lib/direct-request-notify.ts — send a direct-request email to the vendor or the couple
// (client-direct-request-spec.md §3, §5, §6). Server-only; called with after() so a slow email never
// blocks the action. Failures are logged, never thrown.
import "server-only";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { sendOneEmail } from "@/lib/email";
import { coupleEmails } from "@/lib/couple-members";
import { siteUrl } from "@/lib/site";
import { requestEmail, type RequestEvent } from "@/lib/direct-request-messages";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const html = (text: string) => `<p>${esc(text).replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br>")}</p>`;

type Row = {
  id: string;
  project_id: string;
  vendor_id: string;
  couple_first_name: string | null;
  event_date: string;
  hours: number | string | null;
  offer: number | null;
  fee_cents: number;
  decline_reason: string | null;
  decline_note: string | null;
  vendors: { business_name: string; vendor_packages: { price: number }[] | null } | null;
  direct_request_proposals: { price: number; status: string; created_at: string }[] | null;
};

export async function notifyRequest(requestId: string, event: RequestEvent): Promise<void> {
  try {
    const { data } = await db
      .from("direct_requests")
      .select(
        "id, project_id, vendor_id, couple_first_name, event_date, hours, offer, fee_cents, decline_reason, decline_note, " +
          "vendors(business_name, vendor_packages(price)), direct_request_proposals(price, status, created_at)"
      )
      .eq("id", requestId)
      .maybeSingle();
    const r = data as unknown as Row | null;
    if (!r) return;
    const prices = (r.vendors?.vendor_packages ?? []).map((p) => p.price).filter((n) => n > 0);
    const latest = [...(r.direct_request_proposals ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const mail = requestEmail(event, {
      vendorName: r.vendors?.business_name ?? "The vendor",
      coupleFirstName: r.couple_first_name,
      eventDate: r.event_date,
      hours: r.hours == null ? null : Number(r.hours),
      offer: r.offer,
      feeCents: r.fee_cents,
      declineReason: r.decline_reason,
      declineNote: r.decline_note,
      proposalPrice: latest?.price ?? null,
      startingPrice: prices.length ? Math.min(...prices) : null,
      base: siteUrl(),
    });
    let to: string[] = [];
    if (mail.to === "vendor") {
      const { data: p } = await db.from("profiles").select("email").eq("id", r.vendor_id).maybeSingle();
      if (p?.email) to = [p.email as string];
    } else {
      to = await coupleEmails(r.project_id);
    }
    for (const addr of to) {
      const sent = await sendOneEmail({ to: addr, subject: mail.subject, text: mail.text, html: html(mail.text) });
      if (sent.error) console.error("[direct-requests] email", event, sent.error);
    }
  } catch (e) {
    console.error("[direct-requests] notify", event, e instanceof Error ? e.message : e);
  }
}
