// Route guards: signed-out users go to /signin; each role is sent home from the other roles' areas
// (requireCouple / requireVendor / requireAdmin). RLS is the real security — pgTAP covers that.
import { test, expect } from "../../support/test";

const PROTECTED = ["/client/dashboard/our-wedding", "/client/dashboard/budget", "/vendor/dashboard/business", "/vendor/dashboard/leads", "/admin", "/admin/vendors"];

test.describe("Signed out", () => {
  for (const path of PROTECTED) {
    test(`${path} redirects to /signin`, { tag: ["@smoke", "@spec:auth-phase-1"] }, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/signin/);
    });
  }
});

test.describe("Wrong role", () => {
  test("couple can't open the vendor or admin dashboards", { tag: ["@smoke", "@spec:admin-dashboard"] }, async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: "e2e/.auth/couple.json" });
    const page = await ctx.newPage();
    await page.goto("/vendor/dashboard/business");
    await expect(page).toHaveURL(/\/client\/dashboard\//);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/client\/dashboard\//);
    await ctx.close();
  });

  test("vendor can't open the couple or admin dashboards", { tag: ["@smoke", "@spec:admin-dashboard"] }, async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: "e2e/.auth/vendor.json" });
    const page = await ctx.newPage();
    await page.goto("/client/dashboard/our-wedding");
    await expect(page).toHaveURL(/\/vendor\/dashboard\//);
    await page.goto("/admin/pricing");
    await expect(page).toHaveURL(/\/vendor\/dashboard\//);
    await ctx.close();
  });

  test("a plain admin can't open owner-only Pricing (A10)", { tag: ["@regression", "@spec:admin-dashboard"] }, async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: "e2e/.auth/admin.json" });
    const page = await ctx.newPage();
    await page.goto("/admin/pricing");
    await expect(page).toHaveURL(/\/admin\/?$/);
    await ctx.close();
  });
});
