// src/lib/agent-trigger.ts — how routes wake the Vendor Agent and start reading knowledge sources.
// AGENT_WORKFLOW=1 → durable workflows (src/workflows/*); otherwise the old one-pass run after the
// response. Routes call these instead of runVendorAgent / ingestKnowledge directly.
import { after } from "next/server";
import { resumeHook, start } from "workflow/api";
import { runVendorAgent } from "@/agent/vendor/responder";
import { vendorReply, type EscalationResolution } from "@/workflows/vendor-reply";
import { ingestSource } from "@/workflows/knowledge-ingest";
import { ingestKnowledge } from "./knowledge";
import { supabaseAdmin as db } from "./supabase/admin";

export const agentWorkflowOn = () => process.env.AGENT_WORKFLOW === "1";

/**
 * False when the thread's vendor can't answer couples yet (based outside NC/SC, not Verified:
 * phased-launch-spec.md D14). The database refuses their messages anyway; skipping here saves the
 * model call. Unknown → true.
 */
export async function vendorCanConnect(threadId: string) {
  const { data } = await db.from("threads").select("status, vendors(launch_area_ok)").eq("id", threadId).maybeSingle();
  // A lead left in the vendor's old category is read-only (vendor-category-lock-spec.md §5).
  if ((data as { status?: string } | null)?.status === "category_changed") return false;
  const v = (data as { vendors?: { launch_area_ok?: boolean | null } | { launch_area_ok?: boolean | null }[] | null } | null)?.vendors;
  const ok = Array.isArray(v) ? v[0]?.launch_area_ok : v?.launch_area_ok;
  return ok !== false;
}

/** A couple message arrived (triggerMessageId), or the vendor sent guidance for a fresh reply. */
export function triggerVendorAgent(
  threadId: string,
  opts: { triggerMessageId?: string | null; guidance?: string } = {}
) {
  const triggerMessageId = opts.triggerMessageId ?? null;
  if (!agentWorkflowOn()) {
    after(async () => {
      if (await vendorCanConnect(threadId)) await runVendorAgent(threadId, opts.guidance, triggerMessageId);
    });
    return;
  }
  after(async () => {
    if (!(await vendorCanConnect(threadId))) return;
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

/**
 * Read (or re-read) a knowledge source. refresh: the site was read before, so only pages whose
 * text changed are embedded again. Without workflows, the old 45-second crawl runs after the response.
 */
export function triggerKnowledgeIngest(sourceId: string, opts: { refresh?: boolean } = {}) {
  if (!agentWorkflowOn()) {
    after(() => ingestKnowledge(sourceId));
    return;
  }
  after(async () => {
    try {
      await start(ingestSource, [{ sourceId, refresh: opts.refresh ?? false }]);
    } catch (e) {
      console.error("[agent-trigger] ingest start failed, reading directly", sourceId, e instanceof Error ? e.message : e);
      await ingestKnowledge(sourceId);
    }
  });
}
