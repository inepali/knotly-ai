// Accessibility (WCAG 2.1 A/AA) on public pages. Fails on `critical` violations; `serious` ones are
// attached to the report so they're visible without blocking (tighten to serious once the backlog is 0).
import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "../../support/test";

const PAGES = ["/", "/for-vendors", "/wedding-vendors", "/signin", "/coming-soon"];

for (const path of PAGES) {
  test(`${path} has no critical accessibility violations`, { tag: ["@a11y", "@regression"] }, async ({ page }, info) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious");
    if (serious.length) {
      await info.attach("serious-violations.json", { body: JSON.stringify(serious, null, 2), contentType: "application/json" });
    }
    const critical = results.violations.filter((v) => v.impact === "critical");
    expect(critical.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  });
}
