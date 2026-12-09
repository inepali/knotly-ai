// playwright.config.ts — functional E2E tests (docs/TESTING.md).
//   pnpm test:e2e                       local: starts `pnpm dev` unless BASE_URL is set
//   BASE_URL=https://<preview> pnpm test:e2e
// Projects run in this order: seed → auth → (anon | couple | vendor | admin | mobile) → cleanup.
import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./e2e/support/env";

const CI = !!process.env.CI;
const storage = (role: "couple" | "vendor" | "admin") => `e2e/.auth/${role}.json`;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: CI
    ? [["github"], ["list"], ["html", { open: "never", outputFolder: "playwright-report" }], ["junit", { outputFile: "test-results/junit.xml" }]]
    : [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],

  use: {
    baseURL: E2E.baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    // Lets CI through Vercel Deployment Protection on Preview URLs.
    extraHTTPHeaders: E2E.bypassSecret
      ? { "x-vercel-protection-bypass": E2E.bypassSecret, "x-vercel-set-bypass-cookie": "true" }
      : undefined,
  },

  projects: [
    { name: "seed", testMatch: /setup\/seed\.setup\.ts/, teardown: "cleanup" },
    { name: "cleanup", testMatch: /setup\/cleanup\.teardown\.ts/ },
    { name: "auth", testMatch: /setup\/auth\.setup\.ts/, dependencies: ["seed"] },

    {
      name: "anon",
      testMatch: /tests\/(public|auth|api|a11y|journeys)\/.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["auth"],
    },
    {
      name: "couple",
      testMatch: /tests\/couple\/.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], storageState: storage("couple") },
      dependencies: ["auth"],
    },
    {
      name: "vendor",
      testMatch: /tests\/vendor\/.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], storageState: storage("vendor") },
      dependencies: ["auth"],
    },
    {
      name: "admin",
      testMatch: /tests\/admin\/.*\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], storageState: storage("admin") },
      dependencies: ["auth"],
    },
    // Phone layout (the app is a mobile-first PWA): only tests tagged @mobile.
    {
      name: "mobile",
      testMatch: /tests\/couple\/.*\.spec\.ts/,
      grep: /@mobile/,
      use: { ...devices["Pixel 7"], storageState: storage("couple") },
      dependencies: ["auth"],
    },
  ],

  // Local runs start the dev server; CI points BASE_URL at the PR's Vercel Preview.
  webServer: E2E.startServer
    ? { command: "pnpm dev", url: E2E.baseURL, reuseExistingServer: true, timeout: 120_000 }
    : undefined,
});
