// Our Wedding form (CP-2): partial saves persist across reload. Cleanup resets the e2e couple to
// COUPLE_BASELINE, so these edits never leak into the next run. Never clicks "Post to vendors"
// (that starts real vendor agents).
import { test, expect } from "../../support/test";

test.describe("Our Wedding", () => {
  test.describe.configure({ mode: "serial" }); // both tests edit the same couple's single project

  test("saves wedding details and keeps them after reload", { tag: ["@smoke", "@CP-2", "@spec:client-dashboard-my-wedding"] }, async ({ page, marker }) => {
    await page.goto("/client/dashboard/our-wedding");
    const partners = page.getByLabel("Partner names");
    const guests = page.getByLabel("Guest count");
    await expect(partners).toBeVisible();

    await partners.fill(`Alex & Jordan ${marker}`);
    await guests.fill("135");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved.")).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Partner names")).toHaveValue(`Alex & Jordan ${marker}`);
    await expect(page.getByLabel("Guest count")).toHaveValue("135");
  });

  test("every field is optional — saving with a blank guest count works", { tag: ["@regression", "@CP-2", "@spec:client-dashboard-my-wedding"] }, async ({ page }) => {
    await page.goto("/client/dashboard/our-wedding");
    await page.getByLabel("Guest count").fill("");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Guest count")).toHaveValue("");
  });
});
