import { describe, expect, it } from "vitest";
import { mockSb } from "@/lib/actions/test-utils";
import { applyReferralCode, joinUrl, nextCodeChange, setReferralCode, ReferralCode, rewardEmails, shapeOverview, type ReferralRow } from "@/lib/referrals";

const row = (o: Partial<ReferralRow>): ReferralRow => ({
  my_code: "GOLDEN7", referred_by: null, referred_by_status: null, referred_vendor: null, status: null,
  created_at: null, expires_at: null, rewarded_at: null, referrer_amount_cents: 0,
  call_done: false, has_client_review: null, business_approved: false, ...o,
});

describe("ReferralCode", () => {
  it("uppercases and trims", () => expect(ReferralCode.parse(" green7x ")).toBe("GREEN7X"));
  it("rejects confusable letters and junk", () => {
    expect(ReferralCode.safeParse("GOLD0").success).toBe(false);
    expect(ReferralCode.safeParse("AB").success).toBe(false);
    expect(ReferralCode.safeParse("x'; drop").success).toBe(false);
  });
});

describe("shapeOverview", () => {
  it("handles a vendor with no referrals", () => {
    const o = shapeOverview([row({})]);
    expect(o).toMatchObject({ code: "GOLDEN7", invitees: [], earnedCents: 0, paidThisYear: 0, capReached: false, referredBy: null });
  });
  it("counts earnings and this year's paid referrals", () => {
    const now = new Date().toISOString();
    const o = shapeOverview([
      row({ referred_vendor: "A", status: "rewarded", created_at: now, rewarded_at: now, referrer_amount_cents: 2000, call_done: true, has_client_review: true, business_approved: true }),
      row({ referred_vendor: "B", status: "pending", created_at: now, expires_at: now, call_done: true }),
      row({ referred_vendor: "C", status: "reversed", created_at: now, rewarded_at: now, referrer_amount_cents: 2000 }),
    ]);
    expect(o.invitees).toHaveLength(3);
    expect(o.earnedCents).toBe(2000);
    expect(o.paidThisYear).toBe(1);
    expect(o.invitees[1].steps).toEqual({ call: true, review: false, business: false });
  });
  it("shows who referred this vendor", () => {
    expect(shapeOverview([row({ referred_by: "Ink & Ivory", referred_by_status: "pending" })]).referredBy).toEqual({ name: "Ink & Ivory", status: "pending" });
  });
});

describe("applyReferralCode", () => {
  it("validates before calling the database", async () => {
    const { sb } = mockSb({});
    const r = await applyReferralCode(sb, "no");
    expect(r.ok).toBe(false);
  });
  it("passes the database's message through", async () => {
    const { sb } = mockSb({}, { data: "You already have a referral." });
    expect(await applyReferralCode(sb, "green7x")).toEqual({ ok: false, error: "You already have a referral." });
  });
  it("succeeds on ok", async () => {
    const { sb } = mockSb({}, { data: "ok" });
    expect((await applyReferralCode(sb, "GREEN7X")).ok).toBe(true);
  });
});

describe("links and emails", () => {
  it("builds the join link", () => expect(joinUrl("https://www.knotly.net/", "GOLDEN7")).toBe("https://www.knotly.net/join?ref=GOLDEN7"));
  it("tells the referred vendor about the top-up only when there is one", () => {
    const base = { referrerName: "Golden Hour", referredName: "Ink & Ivory", referrerCents: 2000, capped: false, link: "x" };
    expect(rewardEmails({ ...base, referredCents: 1000 }).toReferred?.subject).toContain("$10");
    expect(rewardEmails({ ...base, referredCents: 0 }).toReferred).toBeNull();
    expect(rewardEmails({ ...base, referredCents: 0 }).toReferrer.subject).toContain("$20");
    expect(rewardEmails({ ...base, referredCents: 0, capped: true }).toReferrer.text).toContain("limit");
  });
});

describe("setReferralCode", () => {
  it("checks the format before calling the database", async () => {
    const { sb, calls } = mockSb({});
    for (const bad of ["BIG", "BIGDAYS12345", "B1GDAY", "GOLDO", "big day"]) expect((await setReferralCode(sb, bad)).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
  it("uppercases and saves", async () => {
    const { sb, calls } = mockSb({}, { data: "ok" });
    expect(await setReferralCode(sb, " bigday ")).toEqual({ ok: true, data: "BIGDAY" });
    expect(calls[0].args[0]).toEqual({ p_code: "BIGDAY" });
  });
  it("passes the database's message through (taken, too soon, reserved)", async () => {
    const { sb } = mockSb({}, { data: "That code is taken. Try another." });
    expect(await setReferralCode(sb, "BIGDAY")).toEqual({ ok: false, error: "That code is taken. Try another." });
  });
});

describe("nextCodeChange", () => {
  const now = new Date("2027-01-31T12:00:00Z");
  it("is null when never changed or 30+ days ago", () => {
    expect(nextCodeChange(null, now)).toBeNull();
    expect(nextCodeChange("2026-12-31T00:00:00Z", now)).toBeNull();
  });
  it("is the date 30 days after the last change", () => {
    expect(nextCodeChange("2027-01-20T12:00:00Z", now)?.toISOString()).toBe("2027-02-19T12:00:00.000Z");
  });
});
