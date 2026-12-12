// src/lib/estimates.ts — estimates (quotes) shown inside a conversation.
// A couple sees the price only after opening the estimate through view_quote(), which charges the
// vendor once (first open). The vendor always sees their own estimates in full.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Side } from "./mailbox";

export type EstimateLine = { label: string; amount: number };
export type Estimate = {
  id: string;
  status: string; // sent | accepted | declined | expired
  validUntil: string; // YYYY-MM-DD
  createdAt: string;
  opened: boolean; // the couple has opened it (price visible to them)
  /** Present for the vendor, and for the couple once opened. */
  total: number | null;
  lines: EstimateLine[] | null;
};

type Row = {
  id: string;
  status: string;
  valid_until: string;
  created_at: string;
  first_viewed_at: string | null;
  total?: number;
  line_items?: EstimateLine[];
};

export const isExpired = (e: Pick<Estimate, "status" | "validUntil">, today = new Date().toISOString().slice(0, 10)) =>
  e.status === "expired" || e.validUntil < today;

/** The thread's estimates, oldest first. Prices only when this viewer may see them. */
export async function loadThreadEstimates(sb: SupabaseClient, side: Side, threadId: string): Promise<Estimate[]> {
  const full = side === "vendor";
  const { data } = await sb
    .from("quotes")
    .select(full ? "id, status, valid_until, created_at, first_viewed_at, total, line_items" : "id, status, valid_until, created_at, first_viewed_at")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  const rows = (data ?? []) as unknown as Row[];
  // Couple: prices only for estimates they've already opened (no new charge: view_quote is only
  // called when they press the button).
  const opened = full ? [] : rows.filter((r) => r.first_viewed_at).map((r) => r.id);
  const prices = new Map<string, Row>();
  if (opened.length) {
    const { data: p } = await sb.from("quotes").select("id, total, line_items").in("id", opened);
    for (const r of (p ?? []) as unknown as Row[]) prices.set(r.id, r);
  }
  return rows.map((r) => {
    const priced = full ? r : prices.get(r.id);
    return {
      id: r.id,
      status: r.status,
      validUntil: r.valid_until,
      createdAt: r.created_at,
      opened: !!r.first_viewed_at,
      total: priced?.total ?? null,
      lines: priced?.line_items ?? null,
    };
  });
}

// Opening an estimate (the paid moment) unlocks the vendor's contact details and, on a posted
// project, personal messages. Conversations the couple started are always open for messages.
export type VendorContact = {
  vendorId: string;
  businessName: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
};

export const lockedReplyNotice = (side: Side) =>
  side === "couple"
    ? "Open the estimate to message this vendor and see their contact details."
    : "You can message the couple once they open your estimate.";

type ContactRow = {
  vendor_id: string;
  business_name: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  instagram: string | null;
};

/** The couple's contact card, for the vendor once the couple opened their estimate (lead-contact-reveal-spec.md). */
export type CoupleContact = {
  coupleId: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  noText: boolean;
  noCall: boolean;
};

type CoupleContactRow = {
  couple_id: string;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  no_text: boolean | null;
  no_call: boolean | null;
};

/**
 * Whether this viewer may send messages here, the vendor's contact card if unlocked for the couple,
 * and the couple's contact card if unlocked for the vendor (both open at the same moment).
 */
export async function loadThreadUnlock(sb: SupabaseClient, threadId: string) {
  const [{ data: open }, { data: rows }, { data: coupleRows }] = await Promise.all([
    sb.rpc("thread_messaging_open", { t: threadId }),
    sb.rpc("thread_vendor_contact", { t: threadId }),
    sb.rpc("thread_couple_contact", { t: threadId }),
  ]);
  const row = (Array.isArray(rows) ? rows[0] : rows) as ContactRow | null | undefined;
  const contact: VendorContact | null = row?.vendor_id
    ? {
        vendorId: row.vendor_id,
        businessName: row.business_name,
        phone: row.phone,
        email: row.email,
        website: row.website,
        instagram: row.instagram,
      }
    : null;
  const cRow = (Array.isArray(coupleRows) ? coupleRows[0] : coupleRows) as CoupleContactRow | null | undefined;
  const coupleContact: CoupleContact | null = cRow?.couple_id
    ? {
        coupleId: cRow.couple_id,
        name: cRow.full_name,
        phone: cRow.phone,
        email: cRow.email,
        noText: !!cRow.no_text,
        noCall: !!cRow.no_call,
      }
    : null;
  return { messagingOpen: open === true, contact, coupleContact };
}

/** One vendor's estimate as a card on Our Wedding (step 4). */
export type EstimateCardData = {
  threadId: string;
  threadStatus: string;
  vendor: { id: string; name: string; category: string } | null;
  estimate: Estimate;
};

export const THREAD_STATUS_LABEL: Record<string, string> = {
  quoted: "Estimate received",
  held: "Date on hold",
};

/**
 * Every vendor that sent this couple an estimate, newest estimate per vendor. Like
 * loadThreadEstimates for the couple: prices only for estimates already opened, so loading this
 * never charges a vendor (that only happens when the couple presses "Review estimate").
 */
export async function loadCoupleEstimateCards(sb: SupabaseClient): Promise<EstimateCardData[]> {
  const { data } = await sb
    .from("threads")
    .select("id, status, category, vendors(id, business_name, category), quotes!inner(id, status, valid_until, created_at, first_viewed_at)");
  // threads.category: the category the estimate was asked for, even if the vendor changed theirs since.
  type T = { id: string; status: string; category?: string | null; vendors: { id: string; business_name: string; category: string } | null; quotes: Row[] };
  const threads = (data ?? []) as unknown as T[];
  const latest = threads.map((t) => {
    const qs = [...t.quotes].sort((a, b) => a.created_at.localeCompare(b.created_at));
    return { t, q: qs.filter((x) => x.status !== "declined" && x.status !== "expired").at(-1) ?? qs.at(-1)! };
  });
  const opened = latest.filter((x) => x.q.first_viewed_at).map((x) => x.q.id);
  const prices = new Map<string, Row>();
  if (opened.length) {
    const { data: p } = await sb.from("quotes").select("id, total, line_items").in("id", opened);
    for (const r of (p ?? []) as unknown as Row[]) prices.set(r.id, r);
  }
  return latest.map(({ t, q }) => ({
    threadId: t.id,
    threadStatus: t.status,
    vendor: t.vendors ? { id: t.vendors.id, name: t.vendors.business_name, category: t.category ?? t.vendors.category } : null,
    estimate: {
      id: q.id,
      status: q.status,
      validUntil: q.valid_until,
      createdAt: q.created_at,
      opened: !!q.first_viewed_at,
      total: prices.get(q.id)?.total ?? null,
      lines: prices.get(q.id)?.line_items ?? null,
    },
  }));
}
