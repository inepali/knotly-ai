// src/workflows/vendor-reply-steps.ts — the durable steps of the Vendor Agent workflow.
// Each wraps one function from src/agent/vendor/responder.ts. A step that throws is retried
// (3 times by default); its result is saved, so a finished step never runs twice.
import {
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

export async function stepHandOff(threadId: string, triggerMessageId: string | null, error: string) {
  "use step";
  return handOff(threadId, triggerMessageId, error);
}

export async function stepEscalationOpen(escalationId: string) {
  "use step";
  return escalationOpen(escalationId);
}

export async function stepNudge(escalationId: string, stage: "reminder" | "holding_reply") {
  "use step";
  return nudgeVendor(escalationId, stage);
}
