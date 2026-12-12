// src/lib/actions/direct-requests-draft.ts — gather what the Vendor Agent needs to draft a question
// or a custom package for one direct request (client-direct-request-spec.md step 8). Reads as the
// vendor (RLS: their own request, packages and settings). The draft itself is in
// src/agent/vendor/request-draft.ts; the server action logs usage against the AI allowance.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";
import type { DraftInput } from "@/agent/vendor/request-draft";

export const DraftRequestInput = z.object({ requestId: z.uuid(), kind: z.enum(["question", "package"]) });

type Row = {
  id: string;
  vendor_id: string;
  status: string;
  event_date: string;
  venue: string | null;
  guest_count: number | null;
  hours: number | string | null;
  offer: number | null;
  details: string | null;
  vendor_packages: { name: string } | null;
  direct_request_messages: { sender: string; body: string; created_at: string }[] | null;
};

export async function buildDraftInput(sb: Sb, vendorId: string, input: unknown) {
  const p = parseInput(DraftRequestInput, input);
  if (!p.ok) return p;
  const [{ data: req }, { data: vendor }, { data: pkgs }, { data: settings }, { data: agentName }] = await Promise.all([
    sb
      .from("direct_requests")
      .select("id, vendor_id, status, event_date, venue, guest_count, hours, offer, details, vendor_packages(name), direct_request_messages(sender, body, created_at)")
      .eq("id", p.data.requestId)
      .maybeSingle(),
    sb.from("vendors").select("business_name, category").eq("id", vendorId).maybeSingle(),
    sb.from("vendor_packages").select("name, price, hours, inclusions, active").eq("vendor_id", vendorId),
    sb.from("vendor_agent_settings").select("agent_custom_instructions").eq("vendor_id", vendorId).maybeSingle(),
    sb.rpc("vendor_agent_name", { v: vendorId }),
  ]);
  const r = req as unknown as Row | null;
  if (!r || r.vendor_id !== vendorId) return fail("This request isn't yours.");
  if (!["sent", "clarifying", "proposed"].includes(r.status)) return fail("This request is closed.");
  const v = vendor as { business_name: string; category: string } | null;
  const draft: DraftInput = {
    kind: p.data.kind,
    agentName: (typeof agentName === "string" && agentName) || "your assistant",
    businessName: v?.business_name ?? "the business",
    category: v?.category ?? "",
    customInstructions: (settings as { agent_custom_instructions: string | null } | null)?.agent_custom_instructions ?? null,
    packages: ((pkgs ?? []) as { name: string; price: number; hours: number | string | null; inclusions: string[] | null; active: boolean | null }[])
      .filter((x) => x.active !== false && x.price > 0)
      .map((x) => ({ name: x.name, price: x.price, hours: x.hours == null ? null : Number(x.hours), inclusions: x.inclusions ?? [] })),
    request: {
      eventDate: r.event_date,
      venue: r.venue,
      guestCount: r.guest_count,
      hours: r.hours == null ? null : Number(r.hours),
      offer: r.offer,
      packageName: r.vendor_packages?.name ?? null,
      details: r.details,
      messages: [...(r.direct_request_messages ?? [])]
        .filter((m) => m.sender === "couple" || m.sender === "vendor")
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .slice(-12)
        .map((m) => ({ from: m.sender as "couple" | "vendor", text: m.body })),
    },
  };
  return ok(draft);
}
