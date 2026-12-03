import { describe, expect, it } from "vitest";
import { UUID, mockSb } from "./test-utils";
import {
  adminMarkCallDone,
  adminReviewIdentity,
  adminRevokeVerification,
  adminSetBookingUrl,
  einHash,
  isOwnDocPath,
  submitBusinessIdentity,
} from "./verification";
import { checklist, isBookingUrl, normalizeEin, sidebarLabel, type VerificationStatus } from "@/lib/verification";

const KEY = "k".repeat(64);
const DOC = `${UUID}/ein-abcd1234.pdf`;
const good = {
  legalName: "Big Day Story LLC",
  ein: "12-3456789",
  line1: "134 Main St",
  city: "Charlotte",
  state: "NC",
  zip: "28202",
  docPath: DOC,
};

describe("normalizeEin", () => {
  it("accepts the usual formats", () => {
    expect(normalizeEin("12-3456789")).toBe("123456789");
    expect(normalizeEin(" 123456789 ")).toBe("123456789");
  });
  it("rejects wrong lengths and prefixes the IRS never issues", () => {
    for (const bad of ["1234", "12-34567890", "00-1234567", "07-1234567", "ab-cdefghi"]) expect(normalizeEin(bad)).toBeNull();
  });
});

describe("einHash", () => {
  it("is stable, keyed and never the raw number", () => {
    const h = einHash("123456789", KEY);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).toBe(einHash("123456789", KEY));
    expect(h).not.toBe(einHash("123456789", "x".repeat(64)));
    expect(h).not.toContain("123456789");
  });
  it("refuses to run without a real key", () => {
    expect(() => einHash("123456789", "")).toThrow();
    expect(() => einHash("123456789", "short")).toThrow();
  });
});

describe("submitBusinessIdentity", () => {
  it("sends only the last 4 and the hash, never the full EIN", async () => {
    const { sb, calls } = mockSb({}, { data: null });
    expect(await submitBusinessIdentity(sb, UUID, good, KEY)).toEqual({ ok: true, data: { einLast4: "6789" } });
    const args = calls[0].args[0] as Record<string, string>;
    expect(calls[0].table).toBe("rpc:submit_business_identity");
    expect(args.p_ein_last4).toBe("6789");
    expect(args.p_ein_hash).toBe(einHash("123456789", KEY));
    expect(JSON.stringify(args)).not.toContain("123456789");
  });
  it("validates fields and the document path before the database", async () => {
    const { sb, calls } = mockSb();
    expect((await submitBusinessIdentity(sb, UUID, { ...good, ein: "12" }, KEY)).ok).toBe(false);
    expect((await submitBusinessIdentity(sb, UUID, { ...good, state: "ZZ" }, KEY)).ok).toBe(false);
    expect((await submitBusinessIdentity(sb, UUID, { ...good, zip: "2820" }, KEY)).ok).toBe(false);
    expect((await submitBusinessIdentity(sb, UUID, { ...good, docPath: "someone-else/ein-abcd1234.pdf" }, KEY)).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
  it("explains a duplicate EIN and a missing key", async () => {
    const dup = mockSb({}, { error: { message: "ein_taken" } });
    expect(await submitBusinessIdentity(dup.sb, UUID, good, KEY)).toEqual({
      ok: false,
      error: "This business is already on Knotly. Contact support@knotly.net.",
    });
    const nokey = mockSb();
    expect((await submitBusinessIdentity(nokey.sb, UUID, good, "")).ok).toBe(false);
    expect(nokey.calls).toHaveLength(0);
  });
});

describe("isOwnDocPath", () => {
  it("only accepts the vendor's own verification files", () => {
    expect(isOwnDocPath(UUID, DOC)).toBe(true);
    expect(isOwnDocPath(UUID, `${UUID}/../x.pdf`)).toBe(false);
    expect(isOwnDocPath(UUID, `${UUID}/avatar.pdf`)).toBe(false);
  });
});

describe("admin actions", () => {
  it("requires who was on the call", async () => {
    const { sb, calls } = mockSb({}, { data: true });
    expect((await adminMarkCallDone(sb, "a1", { vendorId: UUID, spokeWith: "" })).ok).toBe(false);
    expect(await adminMarkCallDone(sb, "a1", { vendorId: UUID, spokeWith: "Jane Owner" })).toEqual({ ok: true, data: { verified: true } });
    expect(calls[0].args[0]).toMatchObject({ p_vendor: UUID, p_admin: "a1", p_spoke_with: "Jane Owner" });
  });
  it("needs a note to reject, not to approve", async () => {
    const { sb } = mockSb({}, { data: false });
    expect((await adminReviewIdentity(sb, "a1", { vendorId: UUID, approve: false })).ok).toBe(false);
    expect((await adminReviewIdentity(sb, "a1", { vendorId: UUID, approve: false, note: "Name doesn't match the letter" })).ok).toBe(true);
    expect((await adminReviewIdentity(sb, "a1", { vendorId: UUID, approve: true })).ok).toBe(true);
  });
  it("needs a reason to revoke", async () => {
    const { sb } = mockSb({}, { data: null });
    expect((await adminRevokeVerification(sb, "a1", { vendorId: UUID, reason: "" })).ok).toBe(false);
    expect((await adminRevokeVerification(sb, "a1", { vendorId: UUID, reason: "Business closed" })).ok).toBe(true);
  });
  it("only takes a Google appointment booking page", async () => {
    const { sb, calls } = mockSb({}, { data: null });
    expect((await adminSetBookingUrl(sb, "a1", "https://calendar.google.com/calendar/u/1?cid=abc")).ok).toBe(false);
    expect((await adminSetBookingUrl(sb, "a1", "https://calendar.app.google/AbC123xyz")).ok).toBe(true);
    expect(calls).toHaveLength(1);
  });
});

describe("checklist", () => {
  const base: VerificationStatus = {
    call_status: "not_started", call_done_at: null, has_client_review: false, identity_kind: null,
    identity_status: "not_started", identity_note: null, legal_name: null, address_line1: null, address_city: null,
    address_state: null, address_zip: null, ein_last4: null, has_document: false, submitted_at: null,
    verified_at: null, verification_kind: null,
  };
  it("counts finished steps and labels the sidebar", () => {
    expect(checklist(base).done).toBe(0);
    expect(sidebarLabel(base)).toBe("Get verified (0/3)");
    const two = { ...base, call_status: "done" as const, has_client_review: true, identity_status: "in_review" as const };
    expect(checklist(two)).toMatchObject({ call: "done", review: "done", identity: "review", done: 2 });
    expect(sidebarLabel({ ...two, verified_at: "2026-12-03" })).toBeNull();
  });
  it("flags a rejected business for attention", () => {
    expect(checklist({ ...base, identity_status: "needs_attention" }).identity).toBe("attention");
  });
  it("recognises booking links", () => {
    expect(isBookingUrl("https://calendar.app.google/AbC123xyz")).toBe(true);
    expect(isBookingUrl("https://calendar.google.com/calendar/appointments/schedules/AcZssZ1")).toBe(true);
    expect(isBookingUrl("http://calendar.app.google/x")).toBe(false);
    expect(isBookingUrl("https://calendar.google.com/calendar/u/1?cid=dGhl")).toBe(false);
  });
});
