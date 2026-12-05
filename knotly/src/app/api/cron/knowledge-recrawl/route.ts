// src/app/api/cron/knowledge-recrawl/route.ts — daily: re-read vendor websites last read 30+ days ago,
// a few per day, so the assistant keeps up with price and package changes. Each site runs as its own
// workflow; only pages whose text changed are embedded again (cheap).
// Scheduled in vercel.json; Vercel Cron sends Authorization: Bearer $CRON_SECRET.
import { start } from "workflow/api";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { agentWorkflowOn } from "@/lib/agent-trigger";
import { ingestSource } from "@/workflows/knowledge-ingest";

const DAYS = 30;
const PER_RUN = 20;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  // The old (non-workflow) crawler has a 45-second budget per site; don't run it in bulk.
  if (!agentWorkflowOn()) return Response.json({ started: 0, skipped: "AGENT_WORKFLOW is off" });

  const cutoff = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const { data, error } = await db
    .from("vendor_knowledge")
    .select("id")
    .eq("kind", "website")
    .eq("status", "ready")
    .or(`last_crawled_at.is.null,last_crawled_at.lt.${cutoff}`)
    .order("last_crawled_at", { ascending: true, nullsFirst: true })
    .limit(PER_RUN);
  if (error) {
    console.error("[cron/knowledge-recrawl]", error.message);
    return new Response(error.message, { status: 500 });
  }

  let started = 0;
  for (const src of data ?? []) {
    try {
      await start(ingestSource, [{ sourceId: src.id, refresh: true }]);
      started++;
    } catch (e) {
      console.error("[cron/knowledge-recrawl] start", src.id, e instanceof Error ? e.message : e);
    }
  }
  return Response.json({ started });
}
