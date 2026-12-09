// e2e/support/pages/DashboardShell.ts — the couple/vendor/admin shell: sidebar + sticky header.
import type { Page } from "@playwright/test";
import { expect, expectHealthyPage } from "../test";

/** Sidebar links as the shells define them (CoupleShell.tsx / VendorShell.tsx). */
export const COUPLE_NAV = [
  { label: "Our Wedding", path: "/client/dashboard/our-wedding" },
  { label: "Venue", path: "/client/dashboard/venue" },
  { label: "Estimates", path: "/client/dashboard/vendors" },
  { label: "Budget", path: "/client/dashboard/budget" },
  { label: "Guest List", path: "/client/dashboard/guests" },
  { label: "Wedding Party", path: "/client/dashboard/wedding-party" },
  { label: "Checklist", path: "/client/dashboard/checklist" },
] as const;

export const VENDOR_NAV = [
  { label: "Leads", path: "/vendor/dashboard/leads" },
  { label: "Business", path: "/vendor/dashboard/business" },
  { label: "Portfolio", path: "/vendor/dashboard/portfolio" },
  { label: "Packages", path: "/vendor/dashboard/packages" },
  { label: "Knowledge", path: "/vendor/dashboard/knowledge" },
  { label: "Agent Settings", path: "/vendor/dashboard/agent" },
  { label: "Availability", path: "/vendor/dashboard/availability" },
  { label: "Account", path: "/vendor/dashboard/account" },
] as const;

export class DashboardShell {
  constructor(private readonly page: Page) {}

  // DashboardNav renders <nav aria-label="Dashboard">; on phones it's a horizontal scroller above the page.
  readonly nav = () => this.page.getByRole("navigation", { name: "Dashboard" });
  readonly signOut = () => this.page.getByRole("button", { name: "Sign out" });
  readonly messages = () => this.page.getByRole("link", { name: /^Messages/ });

  /** Click a sidebar link and wait for its page. */
  async open(label: string, path: string) {
    await this.nav().getByRole("link", { name: label, exact: true }).click();
    await expect(this.page).toHaveURL(new RegExp(`${path}(\\?|$)`));
    await expectHealthyPage(this.page);
  }

  async expectReady() {
    await expect(this.signOut()).toBeVisible();
    await expectHealthyPage(this.page);
  }
}
