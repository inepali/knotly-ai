// src/lib/actions/direct-requests-vendor.ts — the vendor's side of direct requests
// (client-direct-request-spec.md §3–6): the Leads cards and Accept / Ask / Send package / Decline.
// The database functions hold the rules (fee, holds, limits, contact-detail removal); this is the
// glue. Runs as the vendor.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";
import { loadOfferCheck, offerComparison, type OfferCheck } from "@/lib/direct-requests";
import type { RequestStatus } from "./direct-requests";

type PgError = { message: string; code?: string };

export function vendorRequestError(e: PgError): string {
  switch (e.code) {
    case "KN402":
      return "Your available balance is too low. Reload on Account to continue.";
    case "KN403":
      return e.message || "Finish verification to answer couples.";
    case "KN409":
      return "Message limit reached. Accept, send a package or decline to continue.";
    case "42501":
      return "This request isn't yours.";
    case "22023":
      return e.message;
    default:
      return "Something went wrong. Please try again.";
  }
}

const Id = z.object({ requestId: z.uuid() });

/** Accept the couple's terms. Returns what it cost (0 = free: already connected, or on a plan). */
export async function acceptDirectRequest(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(Id, input);
  if (!p.ok) return p;
  const { data, error } = await sb.rpc("accept_direct_request", { p_request: p.data.requestId });
  if (error) return fail(vendorRequestError(error));
  return ok({ chargedCents: typeof data === "number" ? data : 0 });
}

export const DECLINE_REASONS = ["date_booked", "price", "outside_area", "not_a_fit", "other"] as const;

const Decline = z
  .object({
    requestId: z.uuid(),
    reason: z.enum(DECLINE_REASONS),
    note: z.string().trim().max(500).optional(),
  })
  .refine((d) => d.reason !== "other" || !!d.note, { message: "Add a short note", path: ["note"] });

export async function declineDirectRequest(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(Decline, input);
  if (!p.ok) return p;
  const { error } = await sb.rpc("decline_direct_request", {
    p_request: p.data.requestId,
    p_reason: p.data.reason,
    p_note: p.data.note || null,
  });
  if (error) return fail(vendorRequestError(error));
  return ok({});
}

const Message = z.object({ requestId: z.uuid(), body: z.string().trim().min(1, "Write a message").max(500) });

export async function vendorRequestMessage(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(Message, input);
  if (!p.ok) return p;
  const { error } = await sb.rpc("send_request_message", { p_request: p.data.requestId, p_body: p.data.body });
  if (error) return fail(vendorRequestError(error));
  return ok({});
}

const item = z.string().trim().min(1).max(200);

export const ProposalInput = z.object({
  requestId: z.uuid(),
  price: z.number().int().positive().max(1_000_000),
  hours: z.number().positive().max(24).optional(),
  deliverables: z.array(item).max(30).default([]),
  addons: z.array(item).max(15).default([]),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
});
export type ProposalInput = z.input<typeof ProposalInput>;

/** Send (or replace) a custom package. The request fee is held until the couple decides. */
export async function sendProposal(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(ProposalInput, input);
  if (!p.ok) return p;
  const { data, error } = await sb.rpc("send_request_proposal", {
    p_request: p.data.requestId,
    p_price: p.data.price,
    p_hours: p.data.hours ?? null,
    p_deliverables: p.data.deliverables,
    p_addons: p.data.addons,
    p_valid_until: p.data.validUntil,
  });
  if (error) return fail(vendorRequestError(error));
  return ok({ proposalId: data as string });
}

// Reading -----------------------------------------------------------------------------------------

export type VendorRequestCard = {
  id: string;
  status: RequestStatus;
  coupleFirstName: string | null;
  eventDate: string;
  venue: string | null;
  guestCount: number | null;
  hours: number | null;
  offer: number | null;
  details: string | null;
  package: { id: string; name: string; price: number } | null;
  feeCents: number;
  expiresAt: string;
  reofferNumber: number;
  threadId: string | null;
  dateStatus: "free" | "booked" | "unknown";
  comparison: string | null;
  messages: { id: string; sender: "couple" | "vendor" | "system"; body: string; createdAt: string }[];
  proposal: { id: string; price: number; hours: number | null; validUntil: string } | null;
};

type Row = {
  id: string;
  status: RequestStatus;
  couple_first_name: string | null;
  event_date: string;
  venue: string | null;
  guest_count: number | null;
  hours: number | string | null;
  offer: number | null;
  details: string | null;
  fee_cents: number;
  expires_at: string;
  reoffer_number: number;
  thread_id: string | null;
  metro_slug: string | null;
  vendor_packages: { id: string; name: string; price: number } | null;
  direct_request_messages: { id: string; sender: "couple" | "vendor" | "system"; body: string; created_at: string }[] | null;
  direct_request_proposals: { id: string; price: number; hours: number | string | null; valid_until: string; status: string }[] | null;
};

const num = (v: number | string | null) => (v == null ? null : Number(v));

/** Open requests first (oldest expiry first), then the last 20 closed ones. RLS: the vendor's own. */
export async function loadVendorRequests(sb: Sb, vendorId: string): Promise<VendorRequestCard[]> {
  const { data } = await sb
    .from("direct_requests")
    .select(
      "id, status, couple_first_name, event_date, venue, guest_count, hours, offer, details, fee_cents, expires_at, reoffer_number, thread_id, metro_slug, " +
        "vendor_packages(id, name, price), direct_request_messages(id, sender, body, created_at), " +
        "direct_request_proposals(id, price, hours, valid_until, status)"
    )
    .eq("vendor_id", vendorId)
    .order("created_at", { ascending: false })
    .limit(60);
  const rows = (data ?? []) as unknown as Row[];
  if (!rows.length) return [];

  const dates = [...new Set(rows.map((r) => r.event_date))];
  const { data: avail } = await sb.from("vendor_availability").select("date, status, hold_expires_at").eq("vendor_id", vendorId).in("date", dates);
  const taken = new Set(
    ((avail ?? []) as { date: string; status: string; hold_expires_at: string | null }[])
      .filter((a) => a.status === "booked" || a.status === "blocked" || (a.status === "held" && (!a.hold_expires_at || a.hold_expires_at > new Date().toISOString())))
      .map((a) => a.date)
  );

  const open = (s: RequestStatus) => s === "sent" || s === "clarifying" || s === "proposed";
  const checks = new Map<string, OfferCheck | null>();
  await Promise.all(
    rows
      .filter((r) => open(r.status) && r.offer != null)
      .map(async (r) =>
        checks.set(r.id, await loadOfferCheck(sb, { vendorId, metro: r.metro_slug, hours: num(r.hours), offer: r.offer }))
      )
  );

  const cards = rows.map<VendorRequestCard>((r) => {
    const live = (r.direct_request_proposals ?? []).find((p) => p.status === "live") ?? null;
    return {
      id: r.id,
      status: r.status,
      coupleFirstName: r.couple_first_name,
      eventDate: r.event_date,
      venue: r.venue,
      guestCount: r.guest_count,
      hours: num(r.hours),
      offer: r.offer,
      details: r.details,
      package: r.vendor_packages,
      feeCents: r.fee_cents,
      expiresAt: r.expires_at,
      reofferNumber: r.reoffer_number,
      threadId: r.thread_id,
      dateStatus: taken.has(r.event_date) ? "booked" : avail ? "free" : "unknown",
      comparison: offerComparison(r.offer, r.vendor_packages, checks.get(r.id) ?? null),
      messages: [...(r.direct_request_messages ?? [])]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((m) => ({ id: m.id, sender: m.sender, body: m.body, createdAt: m.created_at })),
      proposal: live ? { id: live.id, price: live.price, hours: num(live.hours), validUntil: live.valid_until } : null,
    };
  });
  const openCards = cards.filter((c) => open(c.status)).sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  const closed = cards.filter((c) => !open(c.status)).slice(0, 20);
  return [...openCards, ...closed];
}

/** "2 days left", "5 hours left", "less than an hour left", or null once past. */
export function timeLeft(expiresAt: string, now = Date.now()): string | null {
  const ms = new Date(expiresAt).getTime() - now;
  if (!(ms > 0)) return null;
  const h = Math.floor(ms / 3_600_000);
  if (h >= 48) return `${Math.floor(h / 24)} days left`;
  if (h >= 1) return `${h} hour${h === 1 ? "" : "s"} left`;
  return "less than an hour left";
}
