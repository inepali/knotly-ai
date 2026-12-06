import { describe, expect, it } from "vitest";
import { readinessItems, readinessPercent, type ReadinessFacts } from "./readiness";

const empty: ReadinessFacts = {
  businessName: null,
  category: null,
  metro: null,
  bio: null,
  hasAvatar: false,
  homeCitySet: false,
  packages: 0,
  portfolioImages: 0,
  knowledgeReady: 0,
  faqs: 0,
  agentNamed: false,
  contactVerified: false,
  verificationStarted: false,
  outsideLaunchArea: false,
};
const full: ReadinessFacts = {
  businessName: "Ink & Ivory",
  category: "photographer",
  metro: "charlotte-nc",
  bio: "x".repeat(120),
  hasAvatar: true,
  homeCitySet: true,
  packages: 2,
  portfolioImages: 12,
  knowledgeReady: 1,
  faqs: 0,
  agentNamed: true,
  contactVerified: true,
  verificationStarted: true,
  outsideLaunchArea: false,
};

describe("readiness", () => {
  it("weights add up to 100", () => {
    expect(readinessItems(empty).reduce((n, i) => n + i.weight, 0)).toBe(100);
  });
  it("is 0% for a new vendor and 100% when everything is done", () => {
    expect(readinessPercent(readinessItems(empty))).toBe(0);
    expect(readinessPercent(readinessItems(full))).toBe(100);
  });
  it("counts partial progress by weight", () => {
    expect(readinessPercent(readinessItems({ ...empty, packages: 1, agentNamed: true }))).toBe(25);
  });
  it("needs a long enough bio and a photo for the profile", () => {
    const profile = (f: ReadinessFacts) => readinessItems(f).find((i) => i.key === "profile")!.done;
    expect(profile({ ...full, bio: "short" })).toBe(false);
    expect(profile({ ...full, hasAvatar: false })).toBe(false);
  });
  it("accepts 5 FAQs in place of a read source", () => {
    const kb = (f: ReadinessFacts) => readinessItems(f).find((i) => i.key === "knowledge")!.done;
    expect(kb({ ...empty, faqs: 4 })).toBe(false);
    expect(kb({ ...empty, faqs: 5 })).toBe(true);
  });
  it("tells out-of-area vendors verification is required", () => {
    expect(readinessItems({ ...empty, outsideLaunchArea: true }).find((i) => i.key === "verified")!.label).toMatch(/required/);
  });
});
