// src/lib/agent-trigger.ts — how routes wake the Vendor Agent.
// AGENT_WORKFLOW=1 → durable workflow (src/workflows/vendor-reply.ts); otherwise the old one-pass
// run after the response. Routes call these instead of runVendorAgent directly.
import { after } from "next/server";
import { resumeHook, start } from "workflow/api";
import { runVendorAgent } from "@/agent/vendor/responder";
import { vendorReply, type EscalationResolution } from "@/workflows/vendor-reply";
import { supabaseAdmin as db } from "./supabase/admin";

export const agentWorkflowOn = () => process.env.AGENT_WORKFLOW === "1";

/** A couple message arrived (triggerMessageId), or the vendor sent guidance for a fresh reply. */
export function triggerVendorAgent(
  threadId: string,
  opts: { triggerMessageId?: string | null; guidance?: string } = {}
) {
  const triggerMessageId = opts.triggerMessageId ?? null;
  if (!agentWorkflowOn()) {
    after(() => runVendorAgent(threadId, opts.guidance, triggerMessageId));
    return;
  }
  after(async () => {
    try {
      await start(vendorReply, [{ threadId, triggerMessageId, guidance: opts.guidance }]);
    } catch (e) {
      // Workflow runtime unavailable: still answer, the old way.
      console.error("[agent-trigger] start failed, running directly", threadId, e instanceof Error ? e.message : e);
      await runVendorAgent(threadId, opts.guidance, triggerMessageId);
    }
  });
}

/** Tell a waiting workflow the vendor resolved its escalation. False if no run is waiting. */
export async function resumeEscalation(escalationId: string, payload: EscalationResolution) {
  if (!agentWorkflowOn()) return false;
  try {
    await resumeHook(`escalation:${escalationId}`, payload);
    return true;
  } catch {
    return false;
  }
}

/** After a wallet reload: wake every run of this vendor that waited for credits. */
export async function resumeWaitingThreads(vendorId: string) {
  if (!agentWorkflowOn()) return;
  const { data } = await db.from("threads").select("id").eq("vendor_id", vendorId).eq("status", "waiting_credits");
  for (const t of data ?? []) {
    try {
      await resumeHook(`wallet:${vendorId}:${t.id}`, { reloaded: true });
    } catch {
      // No run waiting on this thread (it started before workflows, or already gave up).
    }
  }
}
