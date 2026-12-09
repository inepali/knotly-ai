// Sign-in UI: one form for every role; each role lands on its own home (homeFor in src/lib/auth.ts).
import { test, expect } from "../../support/test";
import { SignInPage } from "../../support/pages/SignInPage";
import { ACCOUNTS } from "../../support/accounts";
import { E2E } from "../../support/env";

test.describe("Sign in", () => {
  test("couple lands on Our Wedding", { tag: ["@smoke", "@mobile", "@spec:auth-phase-1"] }, async ({ page }) => {
    const signin = new SignInPage(page);
    await signin.goto();
    await signin.signIn(ACCOUNTS.couple.email, E2E.password);
    await expect(page).toHaveURL(/\/client\/dashboard\/our-wedding/);
  });

  test("vendor lands on the vendor dashboard", { tag: ["@smoke", "@spec:auth-phase-1"] }, async ({ page }) => {
    const signin = new SignInPage(page);
    await signin.goto();
    await signin.signIn(ACCOUNTS.vendor.email, E2E.password);
    await expect(page).toHaveURL(/\/vendor\/dashboard\//);
  });

  test("admin lands on the admin dashboard", { tag: ["@regression", "@spec:admin-dashboard"] }, async ({ page }) => {
    const signin = new SignInPage(page);
    await signin.goto();
    await signin.signIn(ACCOUNTS.admin.email, E2E.password);
    await expect(page).toHaveURL(/\/admin/);
  });
});

test.describe("Sign in — failures", () => {
  test.use({ consoleGuard: false }); // the 401 from /api/auth/signin is logged by the browser

  test("wrong password shows an error and stays on /signin", { tag: ["@smoke", "@spec:auth-phase-1"] }, async ({ page }) => {
    const signin = new SignInPage(page);
    await signin.goto();
    await signin.signIn(ACCOUNTS.couple.email, `${E2E.password}-wrong`);
    await expect(page.getByText("That email/phone and password don't match.")).toBeVisible();
    await expect(page).toHaveURL(/\/signin/);
  });
});
