// Public, signed-out pages render, have one h1, and never show an error boundary.
import { test, expect, expectHealthyPage } from "../../support/test";

const PAGES = [
  { path: "/", name: "home" },
  { path: "/for-vendors", name: "for vendors" },
  { path: "/coming-soon", name: "couple waitlist" },
  { path: "/wedding-vendors", name: "vendor directory hub" },
  { path: "/signin", name: "sign in" },
  { path: "/signup", name: "sign up" },
];

test.describe("Public pages", () => {
  for (const p of PAGES) {
    test(`${p.name} (${p.path}) renders`, { tag: ["@smoke", "@spec:seo-listing-pages"] }, async ({ page }) => {
      const res = await page.goto(p.path);
      expect(res?.status(), `${p.path} status`).toBeLessThan(400);
      await expectHealthyPage(page);
      if (!["/signin", "/signup"].includes(p.path)) await expect(page.locator("h1")).toHaveCount(1);
    });
  }

  test("directory hub links to city pages that render", { tag: ["@regression", "@spec:seo-listing-pages"] }, async ({ page }) => {
    await page.goto("/wedding-vendors");
    await expect(page.locator('a[href^="/wedding-vendors/"]').first()).toBeVisible();
    const hrefs = await page.locator('a[href^="/wedding-vendors/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
    const city = hrefs.find((h) => /^\/wedding-vendors\/[^/?#]+$/.test(h));
    expect(city, "hub links to at least one city page").toBeTruthy();
    const res = await page.goto(city!);
    expect(res?.status()).toBe(200);
    await expectHealthyPage(page);
    await expect(page.locator("h1")).toContainText(/Wedding/i);
  });
});

test.describe("Not found", () => {
  test.use({ consoleGuard: false }); // the 404 document itself logs a resource error

  test("unknown vendor page is a 404, not a crash", { tag: ["@regression", "@spec:seo-listing-pages"] }, async ({ page }) => {
    const res = await page.goto("/wedding-vendors/nowhere-xx/photographer/does-not-exist-e2e");
    expect(res?.status()).toBe(404);
    await expect(page.getByText(/Application error|Internal Server Error/i)).toHaveCount(0);
  });
});

test.describe("Crawling rules", () => {
  test("robots.txt keeps private areas out of search", { tag: ["@smoke", "@spec:seo-listing-pages"] }, async ({ request }) => {
    const body = await (await request.get("/robots.txt")).text();
    for (const path of ["/api/", "/client/", "/vendor/", "/inbox", "/signin", "/signup"]) {
      expect(body).toContain(`Disallow: ${path}`);
    }
    expect(body).toMatch(/Sitemap: .*\/sitemap\.xml/);
  });

  test("sitemap never lists test vendors or private routes", { tag: ["@regression", "@spec:seo-listing-pages"] }, async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).not.toMatch(/e2e-test-studio/i);
    expect(xml).not.toMatch(/\/client\/|\/vendor\/dashboard|\/admin/);
  });
});
