import { describe, expect, it } from "vitest";
import { mockSb } from "@/lib/actions/test-utils";
import { applyReferralCode, joinUrl, ReferralCode, rewardEmails, shapeOverview, type ReferralRow } from "@/lib/referrals";

const row = (o: Partial<ReferralRow>): ReferralRow => ({
  my_code: "GOLDEN7", referred_by: null, referred_by_status: null, referred_vendor: null, status: null,
  created_at: null, expires_at: null, rewarded_at: null, referrer_amount_cents: 0,
  call_done: false, has_client_review: null, business_approved: false, ...o,
});

describe("ReferralCode", () => {
  it("uppercases and trims", () => expect(ReferralCode.parse(" golden7 ")).toBe("GOLDEN7"));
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
    expect(await applyReferralCode(sb, "golden7")).toEqual({ ok: false, error: "You already have a referral." });
  });
  it("succeeds on ok", async () => {
    const { sb } = mockSb({}, { data: "ok" });
    expect((await applyReferralCode(sb, "GOLDEN7")).ok).toBe(true);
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
