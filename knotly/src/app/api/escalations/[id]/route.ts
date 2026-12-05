// src/app/api/escalations/[id]/resolve/route.ts
import { z } from "zod";
import { after } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { loadVendorCtx } from "@/agent/vendor/context";
import { priceQuote } from "@/agent/vendor/pricing";
import { advanceWaves } from "@/lib/actions/posting";
import { act } from "@/agent/vendor/act";
import { resumeEscalation, triggerVendorAgent } from "@/lib/agent-trigger";
import type { Decision } from "@/agent/vendor/decide";

export const maxDuration = 60;

// Out-of-area estimates: the vendor's travel / accommodation fee for this one (whole dollars,
// null = none). Leaving `fees` out uses their defaults from Service area.
const Fees = z
  .object({
    travel: z.number().int().min(0).max(100_000).nullable(),
    accommodation: z.number().int().min(0).max(100_000).nullable(),
  })
  .optional();

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), fees: Fees }),
  z.object({ action: z.literal("edit"), message: z.string().min(1).max(3000), fees: Fees }),
  // Out of area, not for me: free, silent to the couple, and the next vendor in line is asked.
  z.object({ action: z.literal("pass") }),
  z.object({
    action: z.literal("guide"),
    guidance: z.string().min(3).max(1000),
  }),
  z.object({ action: z.literal("reject") }),
  z.object({ action: z.literal("take_over") }),
]);

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const body = Body.parse(await req.json());

  // Read through RLS: proves this vendor owns the escalation
  const sb = await supabaseServer();
  const { data: esc } = await sb
    .from("escalations")
    .select("*")
    .eq("id", id)
    .single();
  if (!esc) return Response.json({ ok: false }, { status: 404 });

  // Claim it once (double-taps do nothing)
  const resolution = {
    approve: "approved",
    edit: "edited",
    guide: "guided",
    reject: "rejected",
    take_over: "taken_over",
    pass: "passed",
  }[body.action];
  const { data: claimed } = await db
    .from("escalations")
    .update({
      status: "resolved",
      resolution,
      resolved_at: new Date().toISOString(),
    })
    .eq("id", id)
    .neq("status", "resolved")
    .select("id");
  if (!claimed?.length) return Response.json({ ok: true, already: true });

  const ctx = await loadVendorCtx(esc.thread_id);
  if (!ctx) return Response.json({ ok: false }, { status: 404 });
  const decision = esc.decision as Decision;

  switch (body.action) {
    case "approve": // the human's yes replaces the gate
    case "edit": {
      const message = body.action === "edit" ? body.message : undefined;
      if (!message && !decision.message?.trim()) {
        // Nothing drafted (the assistant couldn't reply): the vendor has to write the reply.
        await db.from("escalations").update({ status: "open", resolution: null, resolved_at: null }).eq("id", id);
        return Response.json({ ok: false, error: "There's no draft to approve. Write your reply instead." }, { status: 400 });
      }
      if ((await act(decision, ctx, priceQuote(decision, ctx, body.fees), message)) === "insufficient_balance") {
        // Nothing was sent: put it back in Leads so they can approve after reloading.
        await db
          .from("escalations")
          .update({ status: "open", resolution: null, resolved_at: null })
          .eq("id", id);
        return Response.json(
          { ok: false, error: "Your balance can't cover the $1 lead fee. Reload, then approve again." },
          { status: 402 }
        );
      }
      break;
    }
    case "guide": // "offer 6 hours at $3,600 instead" -> agent rewrites, gate checks again
      // The waiting workflow re-plans with the guidance; with no workflow waiting, start a fresh run.
      if (!(await resumeEscalation(id, { action: "guide", guidance: body.guidance })))
        triggerVendorAgent(esc.thread_id, { guidance: body.guidance });
      break;
    case "take_over": // agent steps back on this thread
      await db
        .from("threads")
        .update({ vendor_agent_paused: true })
        .eq("id", esc.thread_id);
      break;
    case "pass": {
      // Like the agent declining a post: nothing is sent, no hold, no charge. On a posted wedding
      // the slot goes to the next vendor in the queue.
      await db.from("threads").update({ status: "declined" }).eq("id", esc.thread_id);
      const { data: t } = await db.from("threads").select("origin, project_id").eq("id", esc.thread_id).single();
      if (t?.origin === "post") after(() => advanceWaves(t.project_id));
      break;
    }
    case "reject":
      break; // nothing sent
  }
  // Stop the waiting workflow's reminders (no-op when none is waiting).
  if (body.action !== "guide") await resumeEscalation(id, { action: body.action });
  await db.from("agent_audit_log").insert({
    thread_id: esc.thread_id,
    agent: "vendor_agent",
    outcome: `human_${resolution}`,
  });
  return Response.json({ ok: true });
}
