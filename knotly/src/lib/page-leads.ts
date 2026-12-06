// src/lib/page-leads.ts — leads from the "Talk to {agent name}" chat on a vendor's public page:
// the vendor's list, status changes (spam gives the fee back), and the notification email.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "@/lib/actions/result";

export type PageLead = {
  id: string;
  status: "locked" | "held" | "flagged" | "new" | "contacted" | "converted" | "spam" | "out_of_area" | "passed";
  created_at: string;
  wedding_date: string | null;
  need: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  fee_cents: number | null;
  charged_at: string | null;
  thread_id: string | null;
  couple_signed_up: boolean;
  /** Where the wedding is and how far from the vendor's home city (null when not given). */
  location_label: string | null;
  distance_miles: number | null;
  in_area: boolean | null;
};

/** The vendor's page leads, newest first. Contact details are null while a lead is locked. */
export async function listPageLeads(sb: Sb) {
  const { data, error } = await sb.rpc("vendor_page_leads", { p_limit: 50 });
  if (error) return fail(error.message);
  return ok((data ?? []) as PageLead[]);
}

export async function pageLeadTranscript(sb: Sb, leadId: string) {
  if (!z.uuid().safeParse(leadId).success) return fail("Lead not found.");
  const { data, error } = await sb.rpc("vendor_page_lead_transcript", { p_lead: leadId });
  if (error) return fail(error.message);
  return ok((data ?? []) as { role: "visitor" | "assistant"; body: string; created_at: string }[]);
}

export const SetPageLeadStatusInput = z.object({
  id: z.uuid("Lead not found."),
  status: z.enum(["new", "contacted", "converted", "spam"]),
});
export type SetPageLeadStatusInput = z.input<typeof SetPageLeadStatusInput>;

/** Contacted / Converted / Spam. Returns how many cents came back (spam within 14 days). */
export async function setPageLeadStatus(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(SetPageLeadStatusInput, input);
  if (!p.ok) return p;
  const { data, error } = await sb.rpc("set_page_lead_status", { p_lead: p.data.id, p_status: p.data.status });
  if (error) {
    if (/reload/i.test(error.message)) return fail("Reload your balance to see this lead first.");
    if (/not found/i.test(error.message)) return fail("Lead not found.");
    return fail(error.message);
  }
  return ok({ status: p.data.status, creditedCents: typeof data === "number" ? data : 0 });
}

export const DecideOutOfAreaLeadInput = z.object({
  id: z.uuid("Lead not found."),
  unlock: z.boolean(),
});
export type DecideOutOfAreaLeadInput = z.input<typeof DecideOutOfAreaLeadInput>;

/** A page lead past primary coverage: unlock it ($1, or locked until a reload) or pass (free). */
export async function decideOutOfAreaLead(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(DecideOutOfAreaLeadInput, input);
  if (!p.ok) return p;
  const { data, error } = await sb.rpc("decide_out_of_area_lead", { p_lead: p.data.id, p_unlock: p.data.unlock });
  if (error) return fail(/not found/i.test(error.message) ? "Lead not found." : error.message);
  return ok({ status: String(data) as PageLead["status"] });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** "New lead from your page: Priya, Jun 14 2027, …". Contact details stay in the dashboard. */
export function leadEmail(o: {
  businessName: string;
  firstName: string;
  weddingDate: string | null;
  need: string;
  locked: boolean;
  /** The vendor is based outside NC/SC and not Verified yet: kept, not charged (phased launch). */
  held?: boolean;
  link: string;
  /** Past primary coverage: not charged until the vendor unlocks it. */
  outOfArea?: { miles: number; place: string | null } | null;
}) {
  const date = o.weddingDate
    ? new Date(`${o.weddingDate}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    : "date not set";
  const need = o.need.length > 300 ? `${o.need.slice(0, 299)}…` : o.need;
  const far = o.outOfArea ? `${Math.round(o.outOfArea.miles)} mi${o.outOfArea.place ? `, ${o.outOfArea.place}` : ""}` : null;
  const action = o.held
    ? "Finish verification to see their details. Nothing has been charged; the lead waits for you."
    : far
    ? `This wedding is outside your primary area (${far}). Nothing has been charged: unlock it for the lead fee, or pass for free.`
    : o.locked
      ? "Your balance is under the lead fee, so their contact details are locked. Reload to see them."
      : "Their contact details are in your dashboard.";
  const subject = far
    ? `Out-of-area lead (${Math.round(o.outOfArea!.miles)} mi): ${date}`
    : `New lead from your Knotly page: ${o.firstName}, ${date}`;
  const text = `${o.businessName}, a couple left their details on your Knotly page.\n\n${o.firstName} · ${date}\n"${need}"\n\n${action}\n${o.link}`;
  const html = `<p>${esc(o.businessName)}, a couple left their details on your Knotly page.</p>
<p><strong>${esc(o.firstName)}</strong> · ${esc(date)}<br>&ldquo;${esc(need)}&rdquo;</p>
<p>${esc(action)}</p>
<p><a href="${esc(o.link)}">${o.held ? "Finish verification" : far ? "Unlock or pass" : o.locked ? "Reload and see the lead" : "See the lead"}</a></p>`;
  return { subject, text, html };
}
