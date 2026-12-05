import { describe, expect, it } from "vitest";
import { autonomyLockReason, draftOnlyNow } from "./autonomy";

const env = (until?: string) => ({ AUTONOMY_LOCK_UNTIL: until });
const now = new Date("2027-01-10T12:00:00Z");

describe("draftOnlyNow", () => {
  it("is off without a date, and after the date", () => {
    expect(draftOnlyNow(now, env())).toBe(false);
    expect(draftOnlyNow(now, env("2027-01-01T00:00:00Z"))).toBe(false);
    expect(draftOnlyNow(now, env("not a date"))).toBe(false);
  });
  it("is on before the date", () => {
    expect(draftOnlyNow(now, env("2027-01-15T00:00:00Z"))).toBe(true);
  });
});

describe("autonomyLockReason", () => {
  it("explains the launch lock first", () => {
    expect(autonomyLockReason(50, now, env("2027-01-15T05:00:00Z"))).toMatch(/until January 15/);
  });
  it("needs 10 approved drafts after the lock", () => {
    expect(autonomyLockReason(7, now, env())).toBe("Approve 3 more drafts in Leads to let your assistant send on its own.");
    expect(autonomyLockReason(9, now, env())).toMatch(/1 more draft in/);
    expect(autonomyLockReason(10, now, env())).toBeNull();
  });
});
