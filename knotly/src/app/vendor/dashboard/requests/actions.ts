"use server";
// Server actions for the vendor's direct-request cards on Leads (client-direct-request-spec.md §3–6).
// Each re-checks the signed-in vendor, then calls src/lib/actions/direct-requests-vendor.ts (runs as them).
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { notifyRequest } from "@/lib/direct-request-notify";
import { vendorOrError } from "@/lib/vendor-session";
import {
  acceptDirectRequest,
  declineDirectRequest,
  sendProposal,
  vendorRequestMessage,
  type ProposalInput,
} from "@/lib/actions/direct-requests-vendor";

import { reportSpamRequest } from "@/lib/actions/spam";

type Result = { ok: true } | { ok: false; error: string };

const refresh = () => revalidatePath("/vendor/dashboard", "layout");

export async function acceptRequestAction(requestId: string): Promise<Result & { chargedCents?: number }> {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await acceptDirectRequest(me.sb, me.userId, { requestId });
  if (!r.ok) return { ok: false, error: r.error };
  after(() => notifyRequest(requestId, "accepted"));
  refresh();
  return { ok: true, chargedCents: r.data.chargedCents };
}

export async function declineRequestAction(input: { requestId: string; reason: string; note?: string }): Promise<Result> {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await declineDirectRequest(me.sb, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  after(() => notifyRequest(input.requestId, "declined"));
  refresh();
  return { ok: true };
}

export async function vendorRequestMessageAction(requestId: string, body: string): Promise<Result> {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await vendorRequestMessage(me.sb, me.userId, { requestId, body });
  if (!r.ok) return { ok: false, error: r.error };
  after(() => notifyRequest(requestId, "vendor_message"));
  refresh();
  return { ok: true };
}

export async function sendProposalAction(input: ProposalInput): Promise<Result> {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await sendProposal(me.sb, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  after(() => notifyRequest(input.requestId, "proposal"));
  refresh();
  return { ok: true };
}

export async function reportRequestSpamAction(requestId: string, reason: string, details?: string): Promise<Result> {
  const me = await vendorOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await reportSpamRequest(me.sb, me.userId, { requestId, reason, details });
  if (!r.ok) return { ok: false, error: r.error };
  refresh();
  return { ok: true };
}
