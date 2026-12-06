import { describe, expect, it } from "vitest";
import { autonomyLockReason, draftOnlyNow } from "./autonomy";

const now = new Date("2027-01-10T12:00:00Z");

describe("draftOnlyNow (per vendor)", () => {
  it("is off without a date, after the date, and for a bad date", () => {
    expect(draftOnlyNow(null, now)).toBe(false);
    expect(draftOnlyNow(undefined, now)).toBe(false);
    expect(draftOnlyNow("2027-01-01T00:00:00Z", now)).toBe(false);
    expect(draftOnlyNow("not a date", now)).toBe(false);
  });
  it("is on before the vendor's date", () => {
    expect(draftOnlyNow("2027-01-15T00:00:00Z", now)).toBe(true);
    expect(draftOnlyNow(new Date("2027-01-15T00:00:00Z"), now)).toBe(true);
  });
  it("isn't reset for a vendor who signed up long before (their date is in the past)", () => {
    expect(draftOnlyNow("2026-12-20T00:00:00Z", now)).toBe(false);
  });
});

describe("autonomyLockReason", () => {
  it("explains the first two weeks first", () => {
    expect(autonomyLockReason(50, "2027-01-15T05:00:00Z", now)).toMatch(/unlocks on January 15/);
  });
  it("needs 10 approved drafts after the first two weeks", () => {
    expect(autonomyLockReason(7, null, now)).toBe("Approve 3 more drafts in Leads to let your assistant send on its own.");
    expect(autonomyLockReason(9, "2027-01-01T00:00:00Z", now)).toMatch(/1 more draft in/);
    expect(autonomyLockReason(10, null, now)).toBeNull();
  });
});
