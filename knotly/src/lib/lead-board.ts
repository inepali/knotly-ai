// src/lib/lead-board.ts — every lead a vendor has received, kept on the Leads page with a stage
// (docs/specs/lead-contact-reveal-spec.md):
//   new       the wedding only (couple names, location, date, venue)
//   prospect  the couple opened this vendor's estimate (or a direct request connected): + name, phone, email
// The database decides the stage and blanks contact details for 'new' leads (vendor_lead_board).
import { fail, ok, type Sb } from "@/lib/actions/result";

export type LeadStage = "new" | "prospect";

export type LeadBoardRow = {
  threadId: string;
  origin: string;
  category: string | null;
  receivedAt: string;
  coupleNames: string | null;
  weddingDate: string | null;
  location: string | null;
  venue: string | null;
  stage: LeadStage;
  revealedAt: string | null;
  /** Only for prospects; always null for new leads. */
  contact: { name: string | null; phone: string | null; email: string | null; noText: boolean; noCall: boolean } | null;
};

type Raw = {
  thread_id: string;
  origin: string;
  thread_status: string;
  category: string | null;
  received_at: string;
  couple_names: string | null;
  wedding_date: string | null;
  location: string | null;
  venue: string | null;
  stage: string;
  revealed_at: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  no_text: boolean | null;
  no_call: boolean | null;
};

/** Maps one database row. Contact details never leave this function for a 'new' lead. */
export function toLeadBoardRow(r: Raw): LeadBoardRow {
  const stage: LeadStage = r.stage === "prospect" ? "prospect" : "new";
  return {
    threadId: r.thread_id,
    origin: r.origin,
    category: r.category,
    receivedAt: r.received_at,
    coupleNames: r.couple_names?.trim() || null,
    weddingDate: r.wedding_date,
    location: r.location,
    venue: r.venue,
    stage,
    revealedAt: stage === "prospect" ? r.revealed_at : null,
    contact:
      stage === "prospect"
        ? { name: r.contact_name, phone: r.phone, email: r.email, noText: !!r.no_text, noCall: !!r.no_call }
        : null,
  };
}

export async function listLeadBoard(sb: Sb) {
  const { data, error } = await sb.rpc("vendor_lead_board");
  if (error) return fail(error.message);
  return ok(((data ?? []) as Raw[]).map(toLeadBoardRow));
}

/** "Sat, Oct 16, 2027" for a date-only value, without shifting it a day by time zone. */
export function formatWeddingDate(d: string | null) {
  if (!d) return null;
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  if (!y || !m || !day) return null;
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A phone number as a tel: link target (digits and a leading +). */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** How a vendor may reach the couple by phone, from their no-text / no-call choices. */
export function phoneRoutes(c: { phone: string | null; noText: boolean; noCall: boolean }) {
  const call = !!c.phone && !c.noCall;
  const text = !!c.phone && !c.noText;
  const note =
    !c.phone ? null
    : c.noCall && c.noText ? "Prefers no calls or texts. Reach out by email or Knotly messages."
    : c.noCall ? "Prefers texts, no calls."
    : c.noText ? "Prefers calls, no texts."
    : null;
  return { call, text, note };
}
