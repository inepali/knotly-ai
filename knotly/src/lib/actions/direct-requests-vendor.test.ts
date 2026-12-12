import { describe, it, expect } from "vitest";
import { mockSb, UUID } from "./test-utils";
import {
  acceptDirectRequest,
  declineDirectRequest,
  loadVendorRequests,
  sendProposal,
  timeLeft,
  vendorRequestError,
  vendorRequestMessage,
} from "./direct-requests-vendor";

describe("vendor actions", () => {
  it("accept returns what it cost", async () => {
    const m = mockSb({}, { data: 199 });
    expect(await acceptDirectRequest(m.sb, "v", { requestId: UUID })).toEqual({ ok: true, data: { chargedCents: 199 } });
    expect(m.called("rpc:accept_direct_request", "rpc")[0].args[0]).toEqual({ p_request: UUID });
  });

  it("accept explains a low balance", async () => {
    const m = mockSb({}, { error: { message: "Reload", code: "KN402" } as never });
    const r = await acceptDirectRequest(m.sb, "v", { requestId: UUID });
    expect(r.ok === false && r.error).toMatch(/Reload on Account/);
  });

  it("decline needs a note for 'other'", async () => {
    const m = mockSb();
    expect((await declineDirectRequest(m.sb, "v", { requestId: UUID, reason: "other" })).ok).toBe(false);
    expect((await declineDirectRequest(m.sb, "v", { requestId: UUID, reason: "price", note: " Starts higher " })).ok).toBe(true);
    expect(m.called("rpc:decline_direct_request", "rpc")[0].args[0]).toEqual({ p_request: UUID, p_reason: "price", p_note: "Starts higher" });
  });

  it("sends a question and a package", async () => {
    const m = mockSb({}, { data: UUID });
    expect((await vendorRequestMessage(m.sb, "v", { requestId: UUID, body: "Indoors?" })).ok).toBe(true);
    const r = await sendProposal(m.sb, "v", { requestId: UUID, price: 2800, hours: 8, deliverables: ["Two shooters"], validUntil: "2027-01-01" });
    expect(r).toEqual({ ok: true, data: { proposalId: UUID } });
    expect(m.called("rpc:send_request_proposal", "rpc")[0].args[0]).toEqual({
      p_request: UUID,
      p_price: 2800,
      p_hours: 8,
      p_deliverables: ["Two shooters"],
      p_addons: [],
      p_valid_until: "2027-01-01",
    });
  });

  it("maps errors", () => {
    expect(vendorRequestError({ message: "x", code: "KN409" })).toMatch(/Message limit/);
    expect(vendorRequestError({ message: "This request is no longer open.", code: "22023" })).toBe("This request is no longer open.");
    expect(vendorRequestError({ message: "boom" })).toMatch(/went wrong/);
  });
});

describe("timeLeft", () => {
  const now = Date.parse("2026-12-12T12:00:00Z");
  it("reads naturally", () => {
    expect(timeLeft("2026-12-15T12:00:00Z", now)).toBe("3 days left");
    expect(timeLeft("2026-12-12T17:30:00Z", now)).toBe("5 hours left");
    expect(timeLeft("2026-12-12T12:20:00Z", now)).toBe("less than an hour left");
    expect(timeLeft("2026-12-12T11:00:00Z", now)).toBeNull();
  });
});

describe("loadVendorRequests", () => {
  it("puts open requests first and marks booked dates", async () => {
    const row = (id: string, status: string, expires: string, extra = {}) => ({
      id,
      status,
      couple_first_name: "Priya",
      event_date: "2027-10-16",
      venue: "The Mint",
      guest_count: 150,
      hours: "8",
      offer: null,
      details: null,
      fee_cents: 199,
      expires_at: expires,
      reoffer_number: 0,
      thread_id: null,
      metro_slug: "charlotte-nc",
      vendor_packages: null,
      direct_request_messages: [],
      direct_request_proposals: [],
      ...extra,
    });
    const m = mockSb({
      direct_requests: {
        data: [
          row("closed", "declined", "2026-12-10T00:00:00Z"),
          row("late", "sent", "2026-12-20T00:00:00Z"),
          row("soon", "clarifying", "2026-12-14T00:00:00Z", {
            direct_request_proposals: [{ id: "p1", price: 2800, hours: "8", valid_until: "2026-12-19", status: "live" }],
          }),
        ],
      },
      vendor_availability: { data: [{ date: "2027-10-16", status: "booked", hold_expires_at: null }] },
    });
    const cards = await loadVendorRequests(m.sb, UUID);
    expect(cards.map((c) => c.id)).toEqual(["soon", "late", "closed"]);
    expect(cards[0].dateStatus).toBe("booked");
    expect(cards[0].proposal).toEqual({ id: "p1", price: 2800, hours: 8, validUntil: "2026-12-19" });
    expect(cards[0].hours).toBe(8);
  });
});
