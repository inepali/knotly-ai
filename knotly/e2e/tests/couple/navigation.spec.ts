// Couple dashboard shell: every sidebar page opens for a signed-in couple, header is there.
import { test, expect } from "../../support/test";
import { COUPLE_NAV, DashboardShell } from "../../support/pages/DashboardShell";

test.describe("Couple dashboard navigation", () => {
  test("header shows the account and Sign out", { tag: ["@smoke", "@mobile", "@spec:couple-dashboard-header"] }, async ({ page }) => {
    await page.goto("/client/dashboard/our-wedding");
    const shell = new DashboardShell(page);
    await shell.expectReady();
    await expect(shell.messages()).toBeVisible();
  });

  for (const item of COUPLE_NAV) {
    test(`sidebar → ${item.label}`, { tag: ["@smoke", "@mobile", "@spec:client-dashboard-nav"] }, async ({ page }) => {
      await page.goto("/client/dashboard/our-wedding");
      await new DashboardShell(page).open(item.label, item.path);
    });
  }

  test("locked add-ons open a preview, not an error", { tag: ["@regression", "@spec:client-add-ons"] }, async ({ page }) => {
    await page.goto("/client/dashboard/add-ons");
    await new DashboardShell(page).expectReady();
    await expect(page.getByRole("heading").first()).toBeVisible();
  });
});
