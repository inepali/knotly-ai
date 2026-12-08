// Admin dashboard logic (admin-dashboard-spec.md): Eastern-time ranges, funnel, stuck vendors,
// nudges and the digest.
import { describe, expect, it } from "vitest";
import { addDays, etDayKey, etMidnight, fromEtLocalInput, median, parseRange, toEtLocalInput } from "./time";
import {
  cohorts,
  delta,
  funnel,
  kpis,
  newSteps,
  pctLabel,
  progressOf,
  signupSeries,
  stuckVendors,
  weekKey,
  type OnboardingEvent,
  type VendorFactsRow,
} from "./onboarding";
import { checkUnsubscribeToken, DEFAULT_TEMPLATES, mayNudge, renderNudge, templateFor, unsubscribeToken, fill } from "./nudges";
import { buildDigest } from "./digest";
import { needCards } from "./needs";

const NOW = new Date("2026-12-08T16:00:00Z"); // 11:00 AM ET

function row(over: Partial<VendorFactsRow> = {}): VendorFactsRow {
  return {
    vendor_id: "v1",
    email: "v@x.com",
    full_name: "Ana Lee",
    signed_up_at: "2026-12-01T15:00:00Z",
    last_sign_in_at: null,
    provider: "email",
    has_vendor_row: true,
    business_name: "Golden Hour",
    category: "photographer",
    metro_slug: "charlotte",
    home_city_label: "Charlotte, NC",
    bio_length: 0,
    has_avatar: false,
    home_city_set: false,
    packages: 0,
    portfolio_images: 0,
    knowledge_ready: 0,
    faqs: 0,
    agent_named: false,
    contact_verified: true,
    in_launch_area: true,
    is_test: false,
    published: false,
    call_status: "not_started",
    call_booked_at: null,
    call_done_at: null,
    identity_status: "not_started",
    submitted_at: null,
    has_client_review: false,
    verified_at: null,
    referral_code: null,
    referrer_name: null,
    held_leads: 0,
    no_shows: 0,
    nudges: 0,
    last_nudge_at: null,
    wallet_cents: 1000,
    ...over,
  };
}

const complete = (over: Partial<VendorFactsRow> = {}) =>
  row({
    bio_length: 150,
    has_avatar: true,
    home_city_set: true,
    packages: 1,
    portfolio_images: 6,
    faqs: 5,
    agent_named: true,
    call_status: "booked",
    call_booked_at: "2026-12-03T15:00:00Z",
    ...over,
  });

describe("Eastern-time dates", () => {
  it("buckets by the ET day, not UTC", () => {
    expect(etDayKey(new Date("2026-12-09T03:00:00Z"))).toBe("2026-12-08"); // 10 PM ET
  });
  it("finds ET midnight across DST", () => {
    expect(etMidnight("2026-01-15").toISOString()).toBe("2026-01-15T05:00:00.000Z");
    expect(etMidnight("2026-07-01").toISOString()).toBe("2026-07-01T04:00:00.000Z");
    expect(etMidnight("2026-03-08").toISOString()).toBe("2026-03-08T05:00:00.000Z"); // spring-forward day
    expect(etMidnight("2026-11-01").toISOString()).toBe("2026-11-01T04:00:00.000Z"); // fall-back day
  });
  it("parses presets and custom ranges", () => {
    const r = parseRange({}, NOW);
    expect(r.preset).toBe("30d");
    expect(r.days).toBe(30);
    expect(r.toKey).toBe("2026-12-08");
    expect(r.prevTo.getTime()).toBe(r.from.getTime());
    expect(parseRange({ range: "today" }, NOW).days).toBe(1);
    const c = parseRange({ from: "2026-11-01", to: "2026-11-07" }, NOW);
    expect(c.preset).toBe("custom");
    expect(c.days).toBe(7);
    expect(parseRange({ range: "nonsense" }, NOW).preset).toBe("30d");
    expect(parseRange({ from: "2026-12-05", to: "2026-12-01" }, NOW).preset).toBe("30d"); // backwards → default
  });
  it("round-trips datetime-local in ET", () => {
    const d = fromEtLocalInput("2026-12-10T14:30")!;
    expect(d.toISOString()).toBe("2026-12-10T19:30:00.000Z");
    expect(toEtLocalInput(d)).toBe("2026-12-10T14:30");
    expect(fromEtLocalInput("2026-07-10T09:00")!.toISOString()).toBe("2026-07-10T13:00:00.000Z");
    expect(fromEtLocalInput("bad")).toBeNull();
  });
  it("adds calendar days and takes medians", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(weekKey("2026-12-10")).toBe("2026-12-07"); // Thursday → Monday
  });
});

describe("vendor progress", () => {
  it("empty vendor: only signed up and email", () => {
    const p = progressOf(row());
    expect(p.readiness).toBe(5);
    expect(p.done.signed_up && p.done.contact).toBe(true);
    expect(p.done.profile).toBe(false);
    expect(p.currentStep).toBe("profile");
    expect(p.nextStep?.key).toBe("profile");
  });
  it("Activated means readiness 100%", () => {
    const p = progressOf(complete());
    expect(p.readiness).toBe(100);
    expect(p.activated).toBe(true);
    expect(p.currentStep).toBe("call_done");
    expect(progressOf(complete({ portfolio_images: 5 })).activated).toBe(false);
  });
  it("counts verification steps", () => {
    const p = progressOf(complete({ call_status: "done", has_client_review: true, identity_status: "approved", verified_at: "2026-12-07T00:00:00Z" }));
    expect(p.verificationDone).toBe(3);
    expect(p.currentStep).toBeNull();
  });
  it("records new steps once, with exact times where known", () => {
    const p = progressOf(complete({ call_status: "done", call_done_at: "2026-12-05T15:00:00Z" }));
    const have: OnboardingEvent[] = [{ vendor_id: "v1", step: "signed_up", at: "2026-12-01T15:00:00Z", source: "record" }];
    const fresh = newSteps([p], have);
    expect(fresh.find((f) => f.step === "signed_up")).toBeUndefined();
    expect(fresh.find((f) => f.step === "call_done")?.at).toBe("2026-12-05T15:00:00Z");
    expect(fresh.find((f) => f.step === "verification_started")?.at).toBe("2026-12-03T15:00:00Z");
    expect(fresh.find((f) => f.step === "packages")?.at).toBeUndefined();
  });
});

describe("funnel", () => {
  const range = parseRange({ range: "30d" }, NOW);
  const a = progressOf(complete({ vendor_id: "a", signed_up_at: "2026-11-20T15:00:00Z" }));
  const b = progressOf(row({ vendor_id: "b", signed_up_at: "2026-11-25T15:00:00Z" })); // stuck at profile
  const c = progressOf(row({ vendor_id: "c", signed_up_at: "2026-12-07T15:00:00Z" })); // too new to be stuck
  const old = progressOf(row({ vendor_id: "old", signed_up_at: "2026-09-01T15:00:00Z" })); // outside the cohort
  const events: OnboardingEvent[] = [
    { vendor_id: "a", step: "signed_up", at: "2026-11-20T15:00:00Z", source: "record" },
    { vendor_id: "a", step: "contact", at: "2026-11-20T15:00:00Z", source: "sync" },
    { vendor_id: "a", step: "profile", at: "2026-11-22T15:00:00Z", source: "sync" },
    { vendor_id: "a", step: "activated", at: "2026-11-30T15:00:00Z", source: "sync" },
  ];
  const f = funnel([a, b, c, old], events, range, NOW);
  const step = (k: string) => f.find((s) => s.key === k)!;

  it("counts the sign-up cohort only, and steps never go up", () => {
    expect(step("signed_up").count).toBe(3);
    for (let i = 1; i < f.length; i++) expect(f[i].count).toBeLessThanOrEqual(f[i - 1].count);
  });
  it("finds stuck vendors (previous step over 7 days ago)", () => {
    expect(step("profile").stuck).toEqual(["b"]);
  });
  it("median days from the previous step, from timed events", () => {
    expect(step("profile").medianDaysFromPrev).toBe(2);
  });
  it("shares", () => {
    expect(step("activated").pctOfSignups).toBeCloseTo(1 / 3);
    expect(pctLabel(1, 3)).toBe("33% · 1 of 3");
    expect(pctLabel(0, 0)).toBe("—");
  });
  it("kpis", () => {
    const k = kpis([a, b, c, old], events, range);
    expect(k.signups).toBe(3);
    expect(k.activated).toBe(1);
    expect(k.daysToActivated).toBe(10);
    expect(k.activationRate).toBeCloseTo(1 / 3);
  });
  it("stuck vendor list: over a week old, quiet, not activated", () => {
    expect(stuckVendors([a, b, c, old], NOW).map((p) => p.row.vendor_id)).toEqual(["old", "b"]);
    const active = progressOf(row({ vendor_id: "d", signed_up_at: "2026-11-01T00:00:00Z", last_sign_in_at: "2026-12-07T00:00:00Z" }));
    expect(stuckVendors([active], NOW)).toEqual([]);
  });
  it("sign-up series by source", () => {
    const g = progressOf(row({ vendor_id: "g", provider: "google", signed_up_at: "2026-12-07T20:00:00Z" }));
    const r = progressOf(row({ vendor_id: "r", referral_code: "GLDENH4", signed_up_at: "2026-12-07T21:00:00Z" }));
    const s = signupSeries([g, r, c], parseRange({ range: "7d" }, NOW));
    expect(s.buckets).toHaveLength(7);
    const day = s.buckets.find((x) => x.key === "2026-12-07")!;
    expect([day.google, day.referral, day.direct]).toEqual([1, 1, 1]);
    expect(signupSeries([g], parseRange({ range: "90d" }, NOW)).weekly).toBe(true);
  });
  it("cohort table", () => {
    const rows = cohorts([a, b], events, NOW);
    expect(rows[0].size).toBeGreaterThan(0);
    expect(rows.find((x) => x.week === "2026-11-16")?.activated[1]).toBe(1); // a activated in 10 days → within 2 weeks
  });
  it("trend arrows hidden for small numbers", () => {
    expect(delta(3, 2)).toBeNull();
    expect(delta(8, 5)?.dir).toBe("up");
  });
});

describe("nudges", () => {
  it("come from Knotly, never a person, with an opt-out", () => {
    const t = templateFor("packages")!;
    const n = renderNudge(t, { firstName: "Ana", business: "Golden Hour", nextStep: "Add a package", readiness: 40 }, {
      site: "https://www.knotly.net",
      unsubscribe: "https://www.knotly.net/api/unsubscribe/onboarding?u=1&t=x",
    });
    expect(n.html).toContain("The Knotly team");
    expect(n.html).toContain("https://www.knotly.net/vendor/dashboard/packages");
    expect(n.html).toContain("Stop onboarding emails");
    expect(n.text).toContain("Golden Hour");
  });
  it("escapes vendor-provided text", () => {
    const n = renderNudge(DEFAULT_TEMPLATES.profile!, { firstName: "<b>x</b>", business: "A&B", nextStep: "", readiness: 10 }, { site: "https://k", unsubscribe: "https://k/u" });
    expect(n.html).not.toContain("<b>x</b>");
    expect(n.html).toContain("&lt;b&gt;");
  });
  it("owner edits override text but not the link", () => {
    const t = templateFor("packages", JSON.stringify({ subject: "New subject", path: "https://evil.example" }))!;
    expect(t.subject).toBe("New subject");
    expect(t.path).toBe("/vendor/dashboard/packages");
    expect(templateFor("packages", "{not json")!.subject).toBe(DEFAULT_TEMPLATES.packages!.subject);
    expect(fill("{business} is {readiness}%", { firstName: "", business: "X", nextStep: "", readiness: 7 })).toBe("X is 7%");
  });
  it("unsubscribe tokens", () => {
    const tok = unsubscribeToken("user-1", "s3cret");
    expect(checkUnsubscribeToken("user-1", tok, "s3cret")).toBe(true);
    expect(checkUnsubscribeToken("user-2", tok, "s3cret")).toBe(false);
    expect(checkUnsubscribeToken("user-1", "short", "s3cret")).toBe(false);
  });
  it("never nudges test vendors on production", () => {
    expect(mayNudge({ isTest: true, env: "production" })).toBe(false);
    expect(mayNudge({ isTest: true, env: "preview" })).toBe(true);
    expect(mayNudge({ isTest: false, env: "production" })).toBe(true);
  });
});

describe("needs and digest", () => {
  const queue = [
    { item: "calls_requested", total: 2, unassigned: 1, mine: 1, oldest_at: "2026-12-01T00:00:00Z", red: true },
    { item: "documents", total: 0, unassigned: 0, mine: 0, oldest_at: null, red: false },
    { item: "approvals", total: 1, unassigned: 1, mine: 0, oldest_at: "2026-12-08T00:00:00Z", red: false },
  ];
  const cards = needCards(queue, { total: 3, unassigned: 3, mine: 0, oldestAt: "2026-11-01T00:00:00Z", red: true });
  it("hides empty cards and puts red ones first", () => {
    expect(cards.map((c) => c.key)).toEqual(["stuck_vendors", "calls_requested", "approvals"]);
  });
  it("digest: per admin, approvals only for owners, skipped when empty", () => {
    const base = { adminName: "Jo", site: "https://k", myCalls: [], myAssigned: 0, team: { signups: 0, activated: 0, verified: 0 } };
    const admin = buildDigest({ ...base, isOwner: false, needs: cards })!;
    expect(admin.text).not.toContain("Owner approvals");
    const owner = buildDigest({ ...base, isOwner: true, needs: cards })!;
    expect(owner.text).toContain("owner approval");
    expect(buildDigest({ ...base, isOwner: true, needs: [] })).toBeNull();
    const mine = buildDigest({ ...base, isOwner: false, needs: [], myCalls: [{ business: "Golden Hour", at: "2026-12-08T19:00:00Z" }] })!;
    expect(mine.text).toContain("Call with Golden Hour");
  });
});
