// src/workflows/vendor-reply-steps.ts — the durable steps of the Vendor Agent workflow.
// Each wraps one function from src/agent/vendor/responder.ts. A step that throws is retried
// (3 times by default); its result is saved, so a finished step never runs twice.
import {
  aiAllowed,
  carryOut,
  escalationOpen,
  handOff,
  isLatestCoupleMessage,
  nudgeVendor,
  planReply,
  prepareRun,
  type Plan,
} from "@/agent/vendor/responder";

export async function stepIsLatest(threadId: string, messageId: string) {
  "use step";
  return isLatestCoupleMessage(threadId, messageId);
}

export async function stepPrepare(threadId: string) {
  "use step";
  return prepareRun(threadId);
}

/** The model call. Two retries here, plus the Gateway fallback model inside each try. */
export async function stepPlan(threadId: string, guidance: string | undefined) {
  "use step";
  return planReply(threadId, guidance);
}
stepPlan.maxRetries = 2;

export async function stepCarryOut(plan: Plan, triggerMessageId: string | null) {
  "use step";
  return carryOut(plan, triggerMessageId, { managedByWorkflow: true });
}

export async function stepHandOff(
  threadId: string,
  triggerMessageId: string | null,
  error: string,
  kind: "agent_failed" | "ai_paused" = "agent_failed"
) {
  "use step";
  return handOff(threadId, triggerMessageId, error, kind);
}

/** Included replies left, launch period, or a balance for one more reply. */
export async function stepAiAllowed(vendorId: string) {
  "use step";
  return aiAllowed(vendorId);
}

export async function stepEscalationOpen(escalationId: string) {
  "use step";
  return escalationOpen(escalationId);
}

export async function stepNudge(escalationId: string, stage: "reminder" | "holding_reply") {
  "use step";
  return nudgeVendor(escalationId, stage);
}
