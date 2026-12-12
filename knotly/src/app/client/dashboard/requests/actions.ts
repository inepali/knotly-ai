"use server";
// Server actions for direct requests (client-direct-request-spec.md). Each re-checks the signed-in
// couple, then calls the shared function in src/lib/actions/direct-requests.ts (which runs as them).
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { notifyRequest } from "@/lib/direct-request-notify";
import { coupleOrError } from "@/lib/couple-session";
import {
  checkOffer,
  reofferDirectRequest,
  respondToProposal,
  sendDirectRequest,
  sendRequestMessage,
  withdrawDirectRequest,
  type ReofferInput,
  type SendRequestInput,
} from "@/lib/actions/direct-requests";
import type { OfferCheck } from "@/lib/direct-requests";
import { requireWeddingPhone } from "@/lib/actions/couple-contact";

type Result = { ok: true } | { ok: false; error: string };

const refresh = () => revalidatePath("/client/dashboard", "layout");

export async function sendRequestAction(input: SendRequestInput): Promise<Result & { requestId?: string }> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  // The owner's phone is required before any vendor is asked.
  const phone = await requireWeddingPhone(me.sb);
  if (!phone.ok) return { ok: false, error: phone.error };
  const r = await sendDirectRequest(me.sb, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  after(() => notifyRequest(r.data.requestId, "new_request"));
  refresh();
  return { ok: true, requestId: r.data.requestId };
}

export async function checkOfferAction(input: { vendorId: string; metro: string | null; hours: number | null; offer: number | null }): Promise<OfferCheck | null> {
  const me = await coupleOrError();
  if (me.error !== undefined) return null;
  const r = await checkOffer(me.sb, me.userId, input);
  return r.ok ? r.data.check : null;
}

export async function reofferAction(input: ReofferInput): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await reofferDirectRequest(me.sb, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  after(() => notifyRequest(r.data.requestId, "new_request"));
  refresh();
  return { ok: true };
}

export async function withdrawRequestAction(requestId: string): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await withdrawDirectRequest(me.sb, me.userId, { requestId });
  if (!r.ok) return { ok: false, error: r.error };
  refresh();
  return { ok: true };
}

export async function respondProposalAction(proposalId: string, accept: boolean, requestId?: string): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await respondToProposal(me.sb, me.userId, { proposalId, accept });
  if (!r.ok) return { ok: false, error: r.error };
  if (accept && requestId) after(() => notifyRequest(requestId, "package_accepted"));
  refresh();
  return { ok: true };
}

export async function requestMessageAction(requestId: string, body: string): Promise<Result> {
  const me = await coupleOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await sendRequestMessage(me.sb, me.userId, { requestId, body });
  if (!r.ok) return { ok: false, error: r.error };
  after(() => notifyRequest(requestId, "couple_message"));
  refresh();
  return { ok: true };
}
