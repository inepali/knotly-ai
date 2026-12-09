// Admin dashboard (admin-dashboard-spec.md): every admin page opens for an admin.
import { test, expect, expectHealthyPage } from "../../support/test";

const ADMIN_PAGES = ["/admin", "/admin/vendors", "/admin/verifications", "/admin/meetings", "/admin/spam-reports", "/admin/audit", "/admin/team"];

test.describe("Admin dashboard", () => {
  for (const path of ADMIN_PAGES) {
    test(`${path} renders for an admin`, { tag: ["@smoke", "@spec:admin-dashboard"] }, async ({ page }) => {
      const res = await page.goto(path);
      expect(res?.status()).toBeLessThan(400);
      await expect(page).toHaveURL(new RegExp(`${path}(\\?|$)`));
      await expectHealthyPage(page);
    });
  }
});
