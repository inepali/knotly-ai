// src/workflows/knowledge-ingest.ts — read one knowledge source durably (ai-launch-plan-spec.md, Phase 3).
// Websites: discover pages → one step per page (4 at a time, each retried on failure) → finish.
// No 45-second budget, so large sites finish in one go. refresh = monthly re-crawl or Re-read of a
// site read before: unchanged pages (same text hash) are not embedded again.
// FAQs, PDFs and social links are one step (ingestKnowledge).
import { stepFinishSite, stepIngestSingle, stepLearnPage, stepPlanIngest } from "./knowledge-ingest-steps";

export type IngestInput = { sourceId: string; refresh?: boolean };

const PARALLEL_PAGES = 4;

export async function ingestSource(input: IngestInput) {
  "use workflow";
  const plan = await stepPlanIngest(input.sourceId, input.refresh ?? false);
  if (plan.mode === "skip") return { outcome: "skipped" };
  if (plan.mode === "single") {
    await stepIngestSingle(input.sourceId);
    return { outcome: "read" };
  }

  const counts = { learned: 0, unchanged: 0, failed: 0 };
  for (let i = 0; i < plan.pages.length; i += PARALLEL_PAGES) {
    const batch = plan.pages.slice(i, i + PARALLEL_PAGES);
    const results = await Promise.all(
      batch.map((page) => stepLearnPage(input.sourceId, page).catch(() => "error" as const))
    );
    for (const r of results) {
      if (r === "learned") counts.learned++;
      else if (r === "unchanged") counts.unchanged++;
      else counts.failed++;
    }
  }
  await stepFinishSite(input.sourceId);
  return { outcome: "site", pages: plan.pages.length, ...counts };
}
