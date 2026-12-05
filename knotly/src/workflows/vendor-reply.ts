// src/workflows/vendor-reply.ts — the Vendor Agent as a durable workflow (ai-launch-plan-spec.md, Phase 2).
// Started for every couple message when AGENT_WORKFLOW=1 (src/lib/agent-trigger.ts).
//
//   wait 20 s → only the newest couple message is answered
//   can't cover the lead fee → holding reply, then wait for a reload (hook wallet:{vendor}:{thread})
//   plan (model call, retried, fallback model) → send or escalate
//   model unreachable after retries → hand off to the vendor in Leads (never silent)
//   escalated → wait for the vendor (hook escalation:{id}): 2 h reminder, 24 h holding reply
//                + second reminder, keep waiting; "guide" re-plans with the vendor's guidance
import { createHook, sleep } from "workflow";
import {
  stepAiAllowed,
  stepCarryOut,
  stepEscalationOpen,
  stepHandOff,
  stepIsLatest,
  stepNudge,
  stepPlan,
  stepPrepare,
} from "./vendor-reply-steps";

export type VendorReplyInput = { threadId: string; triggerMessageId: string | null; guidance?: string };
export type EscalationResolution = { action: string; guidance?: string };

export const DEBOUNCE = "20s";
const MAX_GUIDE_ROUNDS = 5;

export async function vendorReply(input: VendorReplyInput) {
  "use workflow";
  const { threadId, triggerMessageId } = input;
  let guidance = input.guidance;

  // Debounce couple messages (not vendor guidance): answer once, after the burst.
  if (!guidance && triggerMessageId) {
    await sleep(DEBOUNCE);
    if (!(await stepIsLatest(threadId, triggerMessageId))) return { outcome: "superseded" };
  }

  const prep = await stepPrepare(threadId);
  if (prep.status === "skip") return { outcome: "skipped" };
  if (prep.status === "waiting_credits") {
    try {
      const topUp = createHook<{ reloaded: boolean }>({ token: `wallet:${prep.vendorId}:${threadId}` });
      const r = await Promise.race([
        topUp.then(() => "reloaded" as const),
        sleep("30d").then(() => "gave_up" as const),
      ]);
      if (r === "gave_up") return { outcome: "no_credits" };
    } catch {
      // Another run of this thread is already waiting for the reload; it will answer.
      return { outcome: "waiting_in_other_run" };
    }
    const again = await stepPrepare(threadId);
    if (again.status !== "ready") return { outcome: again.status };
  }

  // This month's included replies are used and the balance can't pay for more: the vendor replies.
  if (!(await stepAiAllowed(prep.vendorId))) {
    await stepHandOff(threadId, triggerMessageId, "AI allowance used and no balance", "ai_paused");
    return { outcome: "ai_paused" };
  }

  for (let round = 0; round < MAX_GUIDE_ROUNDS; round++) {
    // Only the first round answers the couple's message; later rounds follow the vendor's guidance.
    const trigger = round === 0 ? triggerMessageId : null;
    let done;
    try {
      const plan = await stepPlan(threadId, guidance);
      if (!plan) return { outcome: "skipped" };
      done = await stepCarryOut(plan, trigger);
    } catch (e) {
      done = await stepHandOff(threadId, trigger, e instanceof Error ? e.message : String(e));
    }
    if (done.outcome !== "escalated" || !done.escalationId) return { outcome: done.outcome };

    // Wait for the vendor. The hook's promise is created once and raced each time.
    const escalationId = done.escalationId;
    const hook = createHook<EscalationResolution>({ token: `escalation:${escalationId}` });
    const resolved = hook.then((payload) => payload);

    let res = await Promise.race([resolved, sleep("2h").then(() => null)]);
    if (!res) {
      if (await stepEscalationOpen(escalationId)) await stepNudge(escalationId, "reminder");
      res = await Promise.race([resolved, sleep("22h").then(() => null)]);
    }
    if (!res) {
      if (await stepEscalationOpen(escalationId)) await stepNudge(escalationId, "holding_reply");
      res = await Promise.race([resolved, sleep("30d").then(() => null)]);
    }
    if (!res) return { outcome: "unresolved" };
    if (res.action !== "guide" || !res.guidance) return { outcome: `vendor_${res.action}` };
    guidance = res.guidance;
  }
  return { outcome: "too_many_rounds" };
}
