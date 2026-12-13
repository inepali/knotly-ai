// src/agent/vendor/responder.ts — the Vendor Agent's run, in pieces.
// Each exported function is one durable step of src/workflows/vendor-reply.ts (AGENT_WORKFLOW=1),
// and runVendorAgent() chains them directly for the old `after()` path, tests and evals.
// Every step takes and returns plain JSON, so the workflow can persist and retry it.
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { loadVendorCtx, type VendorCtx } from "./context";
import { canSpendAi, recordAiUsage } from "@/lib/ai-usage";
import { decide, type Decision } from "./decide";
import { priceQuote, type Priced } from "./pricing";
import { gate, REASONS } from "./gate";
import { act, escalate } from "./act";
import { verifyCitation } from "./instructions";
import { notify } from "@/lib/email";
import { questionKey } from "@/lib/question-key";
import { draftOnlyNow } from "@/lib/autonomy";
import { siteUrl } from "@/lib/site";

const APP = siteUrl();
/** Marks a system message as the vendor's holding reply, so threads show it under the business. */
export const HOLDING_REPLY = { type: "holding_reply" } as const;
const emailOf = async (id: string) =>
  ((await db.from("profiles").select("email").eq("id", id).single()).data?.email as string | undefined) ?? "";

export type Prepared =
  | { status: "skip" }
  | { status: "waiting_credits"; vendorId: string }
  | { status: "ready"; vendorId: string };

/** Is this still the newest couple message in the thread? (Debounce: only the latest one is answered.) */
export async function isLatestCoupleMessage(threadId: string, messageId: string) {
  const { data } = await db
    .from("messages")
    .select("id")
    .eq("thread_id", threadId)
    .eq("sender", "couple")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return !data || data.id === messageId;
}

/** Was this couple message already answered (sent, escalated or handed off)? */
export async function alreadyHandled(threadId: string, triggerMessageId: string | null) {
  if (!triggerMessageId) return false;
  const { data } = await db
    .from("agent_audit_log")
    .select("id")
    .eq("thread_id", threadId)
    .eq("trigger_message_id", triggerMessageId)
    .in("outcome", ["sent", "escalated", "agent_failed"])
    .limit(1)
    .maybeSingle();
  return !!data;
}

/**
 * Paused thread → skip. Pay-as-you-go vendor who can't cover the $1 lead fee → holding reply to
 * the couple and a reload nudge to the vendor (once), then wait for credits. Otherwise ready.
 */
export async function prepareRun(threadId: string): Promise<Prepared> {
  const { data: t } = await db
    .from("threads")
    .select("vendor_id, status, vendor_agent_paused")
    .eq("id", threadId)
    .single();
  // Paused, or a lead left in the vendor's old category (read-only: vendor-category-lock-spec.md §5).
  if (!t || t.vendor_agent_paused || t.status === "category_changed") return { status: "skip" };

  // Basic/Pro always can. An RPC error lets it run: the estimate still needs the fee (see act()).
  const { data: canTake } = await db.rpc("vendor_can_take_lead", { v: t.vendor_id });
  if (canTake !== false) return { status: "ready", vendorId: t.vendor_id };

  if (t.status !== "waiting_credits") {
    const { data: s } = await db
      .from("vendor_agent_settings")
      .select("holding_reply")
      .eq("vendor_id", t.vendor_id)
      .single();
    await db.from("threads").update({ status: "waiting_credits" }).eq("id", threadId);
    if (s?.holding_reply)
      await db.from("messages").insert({ thread_id: threadId, sender: "system", status: "sent", body: s.holding_reply, payload: HOLDING_REPLY });
    await notify(
      await emailOf(t.vendor_id),
      "A new inquiry is waiting for you",
      "A couple sent you an inquiry. Reload your balance so your agent can reply.",
      `${APP}/vendor/dashboard/account`
    );
  }
  await db.from("agent_audit_log").insert({ thread_id: threadId, agent: "vendor_agent", outcome: "waiting_credits" });
  return { status: "waiting_credits", vendorId: t.vendor_id };
}

export type Plan = {
  ctx: VendorCtx;
  decision: Decision;
  priced: Priced | null;
  pass: boolean;
  violations: string[];
  gateResult: unknown;
};

/** Load context, ask the model, price, gate. No side effects except the usage log. */
export async function planReply(threadId: string, guidance?: string): Promise<Plan | null> {
  const loaded = await loadVendorCtx(threadId);
  if (!loaded || loaded.paused) return null;
  // A vendor's first 14 days: their assistant drafts for approval, whatever level they picked.
  const until = (loaded.settings as { draft_only_until?: string | null }).draft_only_until;
  const ctx = draftOnlyNow(until) ? { ...loaded, settings: { ...loaded.settings, autonomy_level: 0 } } : loaded;
  const raw = await decide(ctx, guidance, {
    onCall: (call) => recordAiUsage({ feature: "vendor_agent", vendorId: ctx.vendorId, threadId }, call),
  });
  // Only an exact excerpt of the vendor's notes is kept; it's shown to the vendor, never the couple.
  const decision = {
    ...raw,
    citedInstruction: verifyCitation(raw.citedInstruction, ctx.settings.agent_custom_instructions),
  };
  const priced = priceQuote(decision, ctx);
  const result = gate(decision, ctx, priced);
  return {
    ctx,
    decision,
    priced,
    pass: result.pass,
    violations: result.pass ? [] : result.violations,
    gateResult: result,
  };
}

export type Done = { outcome: "sent" | "escalated" | "already_handled"; escalationId: string | null };

/** Send the reply or hand it to the vendor. Idempotent per triggering couple message. */
export async function carryOut(
  plan: Plan,
  triggerMessageId: string | null,
  opts: { managedByWorkflow?: boolean } = {}
): Promise<Done> {
  const { ctx, decision, priced } = plan;
  if (await alreadyHandled(ctx.threadId, triggerMessageId)) return { outcome: "already_handled", escalationId: null };

  let outcome: "sent" | "escalated" = plan.pass ? "sent" : "escalated";
  let escalationId: string | null = null;
  if (plan.pass) {
    // The balance can drop between the check and the estimate (another lead, a text):
    // then the vendor approves it after reloading.
    if ((await act(decision, ctx, priced)) === "insufficient_balance") {
      escalationId = await escalate(decision, ctx, priced, ["insufficient_balance"], opts);
      outcome = "escalated";
    }
  } else escalationId = await escalate(decision, ctx, priced, plan.violations, opts);

  await db.from("agent_audit_log").insert({
    thread_id: ctx.threadId,
    agent: "vendor_agent",
    decision,
    gate: plan.gateResult,
    outcome,
    trigger_message_id: triggerMessageId,
  });
  if (outcome === "escalated" && decision.unknownQuestion) await logUnansweredQuestion(ctx, decision.unknownQuestion);
  return { outcome, escalationId };
}

/**
 * The model couldn't be reached even after retries and the fallback model. The vendor gets it in
 * Leads ("reply yourself"), the couple gets the holding reply, never an error.
 */
/** Included replies left this month, or launch period, or a balance to pay for one more reply? */
export async function aiAllowed(vendorId: string) {
  return canSpendAi(vendorId, "vendor_agent");
}

export async function handOff(
  threadId: string,
  triggerMessageId: string | null,
  error: string,
  kind: "agent_failed" | "ai_paused" = "agent_failed"
): Promise<Done> {
  if (await alreadyHandled(threadId, triggerMessageId)) return { outcome: "already_handled", escalationId: null };
  const { data: t } = await db.from("threads").select("vendor_id").eq("id", threadId).single();
  if (!t) return { outcome: "already_handled", escalationId: null };
  const { data: s } = await db
    .from("vendor_agent_settings")
    .select("holding_reply")
    .eq("vendor_id", t.vendor_id)
    .maybeSingle();

  const { data: esc } = await db
    .from("escalations")
    .insert({
      thread_id: threadId,
      vendor_id: t.vendor_id,
      violations: [kind],
      reason: REASONS[kind],
      decision: { responseType: "escalate", message: "", confidence: 0, sources: [], quote: null, escalationReason: kind, unknownQuestion: null, citedInstruction: null },
      due_at: new Date(Date.now() + 2 * 3_600_000).toISOString(),
      managed_by_workflow: true,
    })
    .select("id")
    .single();
  if (s?.holding_reply)
    await db.from("messages").insert({ thread_id: threadId, sender: "system", status: "sent", body: s.holding_reply, payload: HOLDING_REPLY });
  await notify(
    await emailOf(t.vendor_id),
    "A couple is waiting for your reply",
    kind === "ai_paused"
      ? "Your assistant is paused: this month's included replies are used and your balance can't cover more. Reload on your Account page, or reply yourself in Leads."
      : "Your assistant couldn't reply to a new message just now. Please reply yourself in Leads.",
    `${APP}/vendor/dashboard/leads`
  );
  await db.from("agent_audit_log").insert({
    thread_id: threadId,
    agent: "vendor_agent",
    outcome: "agent_failed",
    decision: { error: error.slice(0, 500), kind },
    trigger_message_id: triggerMessageId,
  });
  console.error("[vendor-agent] handed off", threadId, error);
  return { outcome: "escalated", escalationId: (esc?.id as string | undefined) ?? null };
}

/** "Questions your agent couldn't answer" on the Knowledge page. Never breaks a reply. */
async function logUnansweredQuestion(ctx: VendorCtx, question: string) {
  const q = question.replace(/\s+/g, " ").trim().slice(0, 300);
  if (q.length < 3) return;
  const { error } = await db.from("vendor_unanswered_questions").insert({
    vendor_id: ctx.vendorId,
    thread_id: ctx.threadId,
    question: q,
    question_key: questionKey(q),
  });
  if (error) console.error("[vendor-agent] unanswered question", error.message);
}

/** Still waiting on the vendor? ("expired" only means the couple got the holding reply.) */
export async function escalationOpen(escalationId: string) {
  const { data } = await db.from("escalations").select("status").eq("id", escalationId).maybeSingle();
  return !!data && data.status !== "resolved";
}

/** 2 h: reminder to the vendor. 24 h: holding reply to the couple + second reminder. */
export async function nudgeVendor(escalationId: string, stage: "reminder" | "holding_reply") {
  const { data: e } = await db
    .from("escalations")
    .select("thread_id, vendor_id, status, reminders_sent")
    .eq("id", escalationId)
    .maybeSingle();
  if (!e || e.status === "resolved" || e.status === "expired") return;
  const wanted = stage === "reminder" ? 1 : 2;
  if ((e.reminders_sent ?? 0) >= wanted) return; // a retried step doesn't email twice

  if (stage === "holding_reply") {
    const { data: s } = await db
      .from("vendor_agent_settings")
      .select("holding_reply")
      .eq("vendor_id", e.vendor_id)
      .maybeSingle();
    if (s?.holding_reply)
      await db.from("messages").insert({ thread_id: e.thread_id, sender: "system", status: "sent", body: s.holding_reply, payload: HOLDING_REPLY });
  }
  await db
    .from("escalations")
    .update({ status: stage === "reminder" ? "reminded" : "expired", reminders_sent: wanted })
    .eq("id", escalationId)
    .neq("status", "resolved");
  await notify(
    await emailOf(e.vendor_id),
    stage === "reminder" ? "Reminder: a couple is waiting" : "A couple has been waiting a day",
    stage === "reminder"
      ? "Your agent needs your decision on an inquiry."
      : "We sent the couple your holding reply. You can still approve or write your reply in Leads.",
    `${APP}/vendor/dashboard/leads`
  );
}

/** The old path (AGENT_WORKFLOW off): one pass, no retries, no timers (the cron handles those). */
export async function runVendorAgent(threadId: string, guidance?: string, triggerMessageId: string | null = null) {
  const prep = await prepareRun(threadId);
  if (prep.status !== "ready") return;
  if (!(await aiAllowed(prep.vendorId))) {
    await handOff(threadId, triggerMessageId, "AI allowance used and no balance", "ai_paused");
    return;
  }
  const plan = await planReply(threadId, guidance);
  if (!plan) return;
  await carryOut(plan, triggerMessageId);
}
