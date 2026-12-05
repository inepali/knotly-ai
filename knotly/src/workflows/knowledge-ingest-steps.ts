// src/workflows/knowledge-ingest-steps.ts — durable steps for src/workflows/knowledge-ingest.ts.
import { finishSite, ingestKnowledge, learnSitePage, planIngest, type IngestPlan, type PageResult } from "@/lib/knowledge";

export async function stepPlanIngest(sourceId: string, refresh: boolean): Promise<IngestPlan> {
  "use step";
  return planIngest(sourceId, refresh);
}

export async function stepIngestSingle(sourceId: string) {
  "use step";
  await ingestKnowledge(sourceId);
}

/** One page: fetch, clean, split, embed. Throws on failure, so it's retried (3 times by default). */
export async function stepLearnPage(sourceId: string, page: { id: string; url: string; content_hash?: string | null; status?: string }): Promise<PageResult> {
  "use step";
  return learnSitePage(sourceId, page);
}

export async function stepFinishSite(sourceId: string) {
  "use step";
  await finishSite(sourceId);
}
