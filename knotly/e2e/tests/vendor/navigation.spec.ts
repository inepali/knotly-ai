// Vendor dashboard shell: every sidebar page opens for a signed-in vendor.
import { test, expect } from "../../support/test";
import { DashboardShell, VENDOR_NAV } from "../../support/pages/DashboardShell";

test.describe("Vendor dashboard navigation", () => {
  test("header shows Sign out and Messages", { tag: ["@smoke", "@spec:couple-dashboard-header"] }, async ({ page }) => {
    await page.goto("/vendor/dashboard/business");
    const shell = new DashboardShell(page);
    await shell.expectReady();
    await expect(shell.messages()).toBeVisible();
  });

  for (const item of VENDOR_NAV) {
    test(`sidebar → ${item.label}`, { tag: ["@smoke", "@spec:form-first-migration"] }, async ({ page }) => {
      await page.goto("/vendor/dashboard/business");
      await new DashboardShell(page).open(item.label, item.path);
    });
  }

  test("Account page stacks Account, Get Verified and Refer a Friend", { tag: ["@regression", "@spec:vendor-referrals-verification"] }, async ({ page }) => {
    await page.goto("/vendor/dashboard/account");
    for (const name of [/Account/i, /Get Verified/i, /Refer a Friend/i]) {
      await expect(page.getByRole("heading", { name }).first()).toBeVisible();
    }
  });
});

test.describe("Vendor packages", () => {
  test("seeded package is listed", { tag: ["@regression", "@VB-2", "@spec:vendor-package-avatar"] }, async ({ page }) => {
    await page.goto("/vendor/dashboard/packages");
    await expect(page.getByText("E2E Package").first()).toBeVisible();
  });
});
