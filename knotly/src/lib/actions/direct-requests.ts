// src/lib/actions/direct-requests.ts — the couple's side of direct requests
// (client-direct-request-spec.md §1, §5, §6). The database functions hold the rules (cap, fee,
// contact-detail removal, new-offer limit); this is the glue the dashboard calls. Runs as the couple.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";
import { loadOfferCheck } from "@/lib/direct-requests";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((s) => (s ? s : undefined));

export const SendRequestInput = z.object({
  vendorId: z.uuid(),
  eventDate: day,
  venue: optText(200),
  venuePlaceId: optText(300),
  guestCount: z.number().int().min(0).max(5000).optional(),
  packageId: z.uuid().optional(),
  hours: z.number().positive().max(24).optional(),
  offer: z.number().int().positive().max(1_000_000).optional(),
  details: optText(1000),
});
export type SendRequestInput = z.input<typeof SendRequestInput>;

/** Terms make it a direct request; without them the couple asks for an estimate instead. */
export const hasTerms = (i: { packageId?: string | null; hours?: number | null; offer?: number | null }) =>
  !!i.packageId || i.hours != null || i.offer != null;

type PgError = { message: string; code?: string };

// The database's messages are written for couples; codes we know get a clear line.
export function requestError(e: PgError): string {
  switch (e.code) {
    case "KN409":
      return /new offers/i.test(e.message) ? "No new offers left for this vendor." : "You've reached your limit for this category. Raise it on Our Wedding, or withdraw a request.";
    case "KN403":
      return "This vendor can't take requests yet.";
    case "23505":
      return "You already have an open request with this vendor.";
    case "42501":
      return "Please set up your wedding first.";
    case "22023":
      return e.message;
    default:
      return "We couldn't send that. Please try again.";
  }
}

/** Send a direct request (terms required). */
export async function sendDirectRequest(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(SendRequestInput, input);
  if (!p.ok) return p;
  const i = p.data;
  if (!hasTerms(i)) return fail("Add your terms, or ask for an estimate instead.");
  const { data, error } = await sb.rpc("create_direct_request", {
    p_vendor: i.vendorId,
    p_event_date: i.eventDate,
    p_venue: i.venue ?? null,
    p_venue_place_id: i.venuePlaceId ?? null,
    p_guest_count: i.guestCount ?? null,
    p_package: i.packageId ?? null,
    p_hours: i.hours ?? null,
    p_offer: i.offer ?? null,
    p_details: i.details ?? null,
  });
  if (error) return fail(requestError(error));
  return ok({ requestId: data as string });
}

export const ReofferInput = z.object({
  requestId: z.uuid(),
  offer: z.number().int().positive().max(1_000_000),
  hours: z.number().positive().max(24).optional(),
  packageId: z.uuid().optional(),
  details: optText(1000),
});
export type ReofferInput = z.input<typeof ReofferInput>;

/** A higher offer after a decline on price (up to the limit in Admin → Pricing). */
export async function reofferDirectRequest(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(ReofferInput, input);
  if (!p.ok) return p;
  const { data, error } = await sb.rpc("reoffer_direct_request", {
    p_request: p.data.requestId,
    p_offer: p.data.offer,
    p_hours: p.data.hours ?? null,
    p_package: p.data.packageId ?? null,
    p_details: p.data.details ?? null,
  });
  if (error) return fail(requestError(error));
  return ok({ requestId: data as string });
}

const Id = z.object({ requestId: z.uuid() });

export async function withdrawDirectRequest(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(Id, input);
  if (!p.ok) return p;
  const { error } = await sb.rpc("withdraw_direct_request", { p_request: p.data.requestId });
  if (error) return fail(requestError(error));
  return ok({});
}

const Respond = z.object({ proposalId: z.uuid(), accept: z.boolean() });

/** Accept (connects; the vendor pays the held fee) or decline the vendor's custom package. */
export async function respondToProposal(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(Respond, input);
  if (!p.ok) return p;
  const { error } = await sb.rpc("respond_to_proposal", { p_proposal: p.data.proposalId, p_accept: p.data.accept });
  if (error) return fail(requestError(error));
  return ok({});
}

const Message = z.object({ requestId: z.uuid(), body: z.string().trim().min(1, "Write a message").max(500) });

/** A reply before connecting (limited per side; contact details are removed by the database). */
export async function sendRequestMessage(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(Message, input);
  if (!p.ok) return p;
  const { error } = await sb.rpc("send_request_message", { p_request: p.data.requestId, p_body: p.data.body });
  if (error) return fail(error.code === "KN409" ? "Message limit reached. Accept, decline or withdraw to continue." : requestError(error));
  return ok({});
}

const Check = z.object({
  vendorId: z.uuid(),
  metro: z.string().max(80).nullable().optional(),
  hours: z.number().positive().max(24).nullable().optional(),
  offer: z.number().int().positive().max(1_000_000).nullable().optional(),
});

/** The low-offer check for the form (advice only). */
export async function checkOffer(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(Check, input);
  if (!p.ok) return p;
  const r = await loadOfferCheck(sb, {
    vendorId: p.data.vendorId,
    metro: p.data.metro ?? null,
    hours: p.data.hours ?? null,
    offer: p.data.offer ?? null,
  });
  return ok({ check: r });
}

// Reading -----------------------------------------------------------------------------------------

export type RequestStatus = "sent" | "clarifying" | "proposed" | "accepted" | "declined" | "withdrawn" | "expired";

export const DECLINE_REASON_LABELS: Record<string, string> = {
  date_booked: "Date is already booked",
  price: "Offer is below their pricing",
  outside_area: "Outside their service area",
  not_a_fit: "Doesn't fit their services",
  other: "Other",
};

export type CoupleRequestCard = {
  id: string;
  vendor: { id: string; name: string; category: string; startingPrice: number | null };
  status: RequestStatus;
  eventDate: string;
  hours: number | null;
  offer: number | null;
  packageName: string | null;
  details: string | null;
  expiresAt: string;
  createdAt: string;
  threadId: string | null;
  declineReason: string | null;
  declineNote: string | null;
  reofferNumber: number;
  newOffersLeft: number;
  messages: { id: string; sender: "couple" | "vendor" | "system"; body: string; createdAt: string }[];
  proposal: { id: string; price: number; hours: number | null; deliverables: string[]; addons: string[]; validUntil: string } | null;
};

type Row = {
  id: string;
  vendor_id: string;
  status: RequestStatus;
  event_date: string;
  hours: number | string | null;
  offer: number | null;
  details: string | null;
  expires_at: string;
  created_at: string;
  thread_id: string | null;
  decline_reason: string | null;
  decline_note: string | null;
  reoffer_of: string | null;
  reoffer_number: number;
  vendors: { id: string; business_name: string; category: string; vendor_packages: { price: number }[] | null } | null;
  vendor_packages: { name: string } | null;
  direct_request_messages: { id: string; sender: "couple" | "vendor" | "system"; body: string; created_at: string }[] | null;
  direct_request_proposals: { id: string; price: number; hours: number | string | null; deliverables: unknown; addons: unknown; valid_until: string; status: string }[] | null;
};

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const num = (v: number | string | null) => (v == null ? null : Number(v));

/**
 * The couple's requests, newest per vendor first. RLS limits rows to their own wedding.
 * maxReoffers comes from Admin → Pricing (default row); it only decides whether to show the button.
 */
export async function loadCoupleRequests(sb: Sb, maxReoffers: number): Promise<CoupleRequestCard[]> {
  const { data } = await sb
    .from("direct_requests")
    .select(
      "id, vendor_id, status, event_date, hours, offer, details, expires_at, created_at, thread_id, decline_reason, decline_note, reoffer_of, reoffer_number, " +
        "vendors(id, business_name, category, vendor_packages(price)), vendor_packages(name), " +
        "direct_request_messages(id, sender, body, created_at), " +
        "direct_request_proposals(id, price, hours, deliverables, addons, valid_until, status)"
    )
    .order("created_at", { ascending: false });
  const rows = (data ?? []) as unknown as Row[];
  const seen = new Set<string>();
  const cards: CoupleRequestCard[] = [];
  for (const r of rows) {
    if (seen.has(r.vendor_id)) continue; // newest request per vendor (a new offer replaces the declined one)
    seen.add(r.vendor_id);
    const prices = (r.vendors?.vendor_packages ?? []).map((p) => p.price).filter((n) => n > 0);
    const live = (r.direct_request_proposals ?? []).find((p) => p.status === "live") ?? null;
    cards.push({
      id: r.id,
      vendor: {
        id: r.vendor_id,
        name: r.vendors?.business_name ?? "Vendor",
        category: r.vendors?.category ?? "",
        startingPrice: prices.length ? Math.min(...prices) : null,
      },
      status: r.status,
      eventDate: r.event_date,
      hours: num(r.hours),
      offer: r.offer,
      packageName: r.vendor_packages?.name ?? null,
      details: r.details,
      expiresAt: r.expires_at,
      createdAt: r.created_at,
      threadId: r.thread_id,
      declineReason: r.decline_reason,
      declineNote: r.decline_note,
      reofferNumber: r.reoffer_number,
      newOffersLeft: Math.max(0, maxReoffers - r.reoffer_number),
      messages: [...(r.direct_request_messages ?? [])]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((m) => ({ id: m.id, sender: m.sender, body: m.body, createdAt: m.created_at })),
      proposal: live
        ? { id: live.id, price: live.price, hours: num(live.hours), deliverables: strings(live.deliverables), addons: strings(live.addons), validUntil: live.valid_until }
        : null,
    });
  }
  return cards;
}

export const STATUS_LABEL: Record<RequestStatus, string> = {
  sent: "Sent",
  clarifying: "Questions back and forth",
  proposed: "Custom package received",
  accepted: "Connected",
  declined: "Declined",
  withdrawn: "Withdrawn",
  expired: "Expired",
};

/** Open requests still waiting on someone. */
export const isOpen = (s: RequestStatus) => s === "sent" || s === "clarifying" || s === "proposed";
