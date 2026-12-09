// e2e/support/accounts.ts — the dedicated E2E accounts. Separate from the manual test accounts
// (customer1..3@, vendor1..6@) and from Big Day Story; tests never touch those.
import { E2E } from "./env";

export type Role = "couple" | "vendor" | "admin";

export const ACCOUNTS: Record<Role, { email: string; name: string }> = {
  couple: { email: `e2e-couple@${E2E.emailDomain}`, name: "E2E Couple" },
  vendor: { email: `e2e-vendor@${E2E.emailDomain}`, name: "E2E Test Studio" },
  admin: { email: `e2e-admin@${E2E.emailDomain}`, name: "E2E Admin" },
};

/** The couple's wedding as the seed leaves it; tests that edit it are reset to this by cleanup. */
export const COUPLE_BASELINE = {
  partner_names: "Alex & Jordan (E2E)",
  wedding_date: "2027-10-16",
  metro_slug: "charlotte-nc",
  venue: "E2E Test Venue",
  guest_count: 120,
  budget_total: 30000,
  style: "classic, garden",
  love_story: "Seeded by the E2E suite.",
  needs: ["photographer", "dj"],
};

export const VENDOR_BASELINE = {
  business_name: ACCOUNTS.vendor.name,
  category: "photographer",
  bio: "Seeded by the E2E suite. Not a real business; hidden from search (is_test).",
  metro_slug: "charlotte-nc",
  location: "SRID=4326;POINT(-80.84 35.22)",
  price_min: 2000,
  price_max: 2000,
  published: true,
  is_test: true,
  packages: [{ name: "E2E Package", price: 2000, inclusions: ["6 hours", "online gallery"] }],
};
