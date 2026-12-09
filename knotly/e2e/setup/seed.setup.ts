// e2e/setup/seed.setup.ts — creates/refreshes the e2e accounts and their baseline data on knotly-dev.
import { test as setup } from "@playwright/test";
import { ensureAccount, seedCouple, seedVendor } from "../support/seed";

setup("seed e2e accounts on knotly-dev", async () => {
  const [couple, vendor] = await Promise.all([ensureAccount("couple"), ensureAccount("vendor"), ensureAccount("admin")]);
  await seedCouple(couple);
  await seedVendor(vendor);
});
