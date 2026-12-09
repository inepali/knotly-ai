// e2e/setup/cleanup.teardown.ts — runs after every project: puts the e2e accounts back to baseline
// and removes rows this run created (CLEANUP_STEPS in support/seed.ts).
import { test as teardown } from "@playwright/test";
import { CLEANUP_STEPS, ensureAccount } from "../support/seed";
import { MARKER } from "../support/env";

teardown("clean up e2e data", async () => {
  const ids = {
    couple: await ensureAccount("couple"),
    vendor: await ensureAccount("vendor"),
    admin: await ensureAccount("admin"),
  };
  const failures: string[] = [];
  for (const step of CLEANUP_STEPS) {
    try {
      await step.run(ids, MARKER);
    } catch (e) {
      failures.push(`${step.name}: ${(e as Error).message}`);
    }
  }
  if (failures.length) throw new Error(`Cleanup failed:\n${failures.join("\n")}`);
});
