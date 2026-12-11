// src/lib/mailbox.ts — Inbox / Sent / Drafts for couples and vendors.
// All reads go through the signed-in user's client, so RLS decides what they see:
// couples see their threads (including drafts); vendors only see sent messages.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type Side = "couple" | "vendor";
export type Folder = "inbox" | "sent" | "drafts";

const SIDE_OF: Record<string, Side | "system"> = {
  couple: "couple",
  couple_agent: "couple",
  vendor: "vendor",
  vendor_agent: "vendor",
  system: "system",
};

export type MailItem = {
  id: string;
  threadId: string;
  sender: string;
  status: "sent" | "pending_approval";
  subject: string | null;
  body: string;
  createdAt: string;
  readAt: string | null;
  counterpart: string; // the other party's display name
  folder: Folder;
  isNew: boolean; // received and not opened yet
  warnings: string[]; // the agent's notes on one of your own drafts (e.g. "below your price floor")
  quoteId: string | null; // the estimate this message came with, if any
  from: Side | "system"; // whose side the message speaks for (a holding reply speaks for the vendor)
  autoReply: boolean; // the vendor's automatic holding reply
};

export type MailRow = {
  id: string;
  thread_id: string;
  sender: string;
  status: "sent" | "pending_approval";
  subject: string | null;
  body: string;
  created_at: string;
  read_at: string | null;
  payload: { warnings?: string[]; quoteId?: string; type?: string } | null;
  threads: {
    vendor_id: string;
    vendors: { business_name: string } | null;
    couple_projects: { partner_names: string | null } | null;
  } | null;
};

const SELECT =
  "id, thread_id, sender, status, subject, body, created_at, read_at, payload, threads(vendor_id, vendors(business_name), couple_projects(partner_names))";

export async function getViewer(sb: SupabaseClient) {
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user || user.is_anonymous) return null;
  const { data: profile } = await sb.from("profiles").select("role").eq("id", user.id).single();
  // Admins use the couple view for now; they have no conversations of their own.
  const side: Side = profile?.role === "vendor" ? "vendor" : "couple";
  return { id: user.id, side, email: user.email ?? user.phone ?? "" };
}

/** Knotly's own messages sent on the couple's behalf (their posted wedding, their chat on a
 *  vendor's page): the couple sent them, the vendor received them. */
const COUPLE_SYSTEM_TYPES = ["project_post", "public_chat_transcript"];

/** Whose side a message speaks for. Same rule as mark_thread_read in the database. */
export function messageSide(sender: string, type: string | undefined): Side | "system" {
  if (sender === "system" && type === "holding_reply") return "vendor";
  if (sender === "system" && type && COUPLE_SYSTEM_TYPES.includes(type)) return "couple";
  return SIDE_OF[sender] ?? "system";
}

export function toItem(r: MailRow, side: Side): MailItem {
  const autoReply = r.sender === "system" && r.payload?.type === "holding_reply";
  const from = messageSide(r.sender, r.payload?.type);
  const mine = from === side;
  const folder: Folder = r.status === "pending_approval" ? "drafts" : mine ? "sent" : "inbox";
  return {
    id: r.id,
    threadId: r.thread_id,
    sender: r.sender,
    status: r.status,
    subject: r.subject,
    body: r.body,
    createdAt: r.created_at,
    readAt: r.read_at,
    counterpart:
      side === "couple"
        ? (r.threads?.vendors?.business_name ?? "Vendor")
        : (r.threads?.couple_projects?.partner_names ?? "A couple"),
    folder,
    isNew: folder === "inbox" && !r.read_at,
    warnings: folder === "drafts" && mine ? (r.payload?.warnings ?? []) : [],
    quoteId: typeof r.payload?.quoteId === "string" ? r.payload.quoteId : null,
    from,
    autoReply,
  };
}

export async function loadMailbox(sb: SupabaseClient, side: Side) {
  const { data, error } = await sb
    .from("messages")
    .select(SELECT)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data as unknown as MailRow[]).map((r) => toItem(r, side));
}

/**
 * How many received messages are unopened — the same rule as `isNew`, as one head-only count
 * (no rows loaded). RLS limits it to the viewer's own threads.
 */
export async function countUnread(sb: SupabaseClient, side: Side): Promise<number> {
  const own = Object.keys(SIDE_OF).filter((s) => SIDE_OF[s] === side);
  let q = sb
    .from("messages")
    .select("id", { count: "exact", head: true })
    .is("read_at", null)
    .neq("status", "pending_approval")
    .not("sender", "in", `(${own.join(",")})`);
  // Knotly's own messages count only for the side that received them (see messageSide):
  // a holding reply isn't new to the vendor, and the couple's posted wedding or chat isn't new to them.
  if (side === "vendor") q = q.or("sender.neq.system,payload->>type.is.null,payload->>type.neq.holding_reply");
  else q = q.or(`sender.neq.system,payload->>type.is.null,payload->>type.not.in.(${COUPLE_SYSTEM_TYPES.join(",")})`);
  const { count, error } = await q;
  if (error) return 0; // a badge is never worth breaking the page
  return count ?? 0;
}

export async function loadThread(sb: SupabaseClient, side: Side, threadId: string) {
  const { data, error } = await sb
    .from("messages")
    .select(SELECT)
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data as unknown as MailRow[]).map((r) => toItem(r, side));
}

export function isMine(sender: string, side: Side) {
  return SIDE_OF[sender] === side;
}
