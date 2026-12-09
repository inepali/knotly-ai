// e2e/support/test.ts — import `test` and `expect` from here, not from @playwright/test.
// Adds: a guard that fails a test on uncaught page errors / console.error, and `marker` for
// naming anything the test creates (cleanup finds it by this text).
import { test as base, expect, type Page } from "@playwright/test";
import { MARKER } from "./env";

// Console messages that are known and harmless. Every entry needs an issue link or reason.
const ALLOWED_CONSOLE = [
  /Download the React DevTools/, // dev-mode banner
  /\[Fast Refresh\]/, // dev-mode HMR
  /Failed to load resource: the server responded with a status of 401/, // expected on auth-negative tests
];

type Fixtures = {
  marker: string;
  /** Opt out per test: `test.use({ consoleGuard: false })` with a comment saying why. */
  consoleGuard: boolean;
};

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern -- Playwright fixtures must destructure their deps
  marker: async ({}, use, info) => use(`${MARKER} w${info.workerIndex}`),
  consoleGuard: [true, { option: true }],

  page: async ({ page, consoleGuard }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      const text = msg.text();
      if (!ALLOWED_CONSOLE.some((re) => re.test(text))) problems.push(`console.error: ${text}`);
    });
    await use(page);
    if (consoleGuard) expect(problems, "page logged errors (see docs/TESTING.md §4 rule 7)").toEqual([]);
  },
});

export { expect };

/** Next.js error boundary / not-found text the app must never show on a healthy page. */
export async function expectHealthyPage(page: Page) {
  await expect(page.getByText(/Application error|Internal Server Error|This page could not be found/i)).toHaveCount(0);
}
