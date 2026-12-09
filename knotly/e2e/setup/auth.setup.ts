// e2e/setup/auth.setup.ts — signs each role in once through the real API and saves the session
// cookies to e2e/.auth/<role>.json, which the role projects load (docs/TESTING.md §4 rule 6).
import { test as setup, expect } from "@playwright/test";
import { ACCOUNTS, type Role } from "../support/accounts";
import { E2E } from "../support/env";

const LANDING: Record<Role, RegExp> = {
  couple: /\/client\/dashboard\//,
  vendor: /\/vendor\/dashboard\//,
  admin: /\/admin/,
};

for (const role of ["couple", "vendor", "admin"] as const) {
  setup(`sign in as ${role}`, async ({ page }) => {
    const res = await page.request.post("/api/auth/signin", {
      data: { method: "email", identifier: ACCOUNTS[role].email, password: E2E.password },
    });
    expect(res.status(), `sign-in for ${ACCOUNTS[role].email}`).toBe(200);

    // Prove the cookie works: the role's home page loads instead of redirecting to /signin.
    const home = role === "couple" ? "/client/dashboard/our-wedding" : role === "vendor" ? "/vendor/dashboard/business" : "/admin";
    await page.goto(home);
    await expect(page).toHaveURL(LANDING[role]);
    await page.context().storageState({ path: `e2e/.auth/${role}.json` });
  });
}
