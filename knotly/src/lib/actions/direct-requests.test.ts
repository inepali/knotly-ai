import { describe, it, expect } from "vitest";
import { mockSb, UUID } from "./test-utils";
import {
  checkOffer,
  hasTerms,
  loadCoupleRequests,
  reofferDirectRequest,
  requestError,
  respondToProposal,
  sendDirectRequest,
  sendRequestMessage,
  withdrawDirectRequest,
} from "./direct-requests";

const base = { vendorId: UUID, eventDate: "2027-10-16", venue: "The Mint", guestCount: 150 };

describe("hasTerms", () => {
  it("needs hours, an offer or a package", () => {
    expect(hasTerms({})).toBe(false);
    expect(hasTerms({ hours: 8 })).toBe(true);
    expect(hasTerms({ offer: 3000 })).toBe(true);
    expect(hasTerms({ packageId: UUID })).toBe(true);
  });
});

describe("sendDirectRequest", () => {
  it("refuses a request without terms (estimate path instead)", async () => {
    const m = mockSb();
    const r = await sendDirectRequest(m.sb, "u", base);
    expect(r.ok).toBe(false);
    expect(m.called("rpc:create_direct_request", "rpc")).toHaveLength(0);
  });

  it("calls create_direct_request with the terms", async () => {
    const m = mockSb({}, { data: UUID });
    const r = await sendDirectRequest(m.sb, "u", { ...base, hours: 8, offer: 3200, details: "  Indoor  " });
    expect(r).toEqual({ ok: true, data: { requestId: UUID } });
    expect(m.called("rpc:create_direct_request", "rpc")[0].args[0]).toEqual({
      p_vendor: UUID,
      p_event_date: "2027-10-16",
      p_venue: "The Mint",
      p_venue_place_id: null,
      p_guest_count: 150,
      p_package: null,
      p_hours: 8,
      p_offer: 3200,
      p_details: "Indoor",
    });
  });

  it("validates the input", async () => {
    const r = await sendDirectRequest(mockSb().sb, "u", { ...base, eventDate: "soon", offer: 10 });
    expect(r.ok).toBe(false);
  });

  it("explains known database errors", async () => {
    const m = mockSb({}, { error: { message: "x", code: "KN409" } as never });
    const r = await sendDirectRequest(m.sb, "u", { ...base, offer: 3000 });
    expect(r.ok === false && r.error).toMatch(/reached your limit/);
  });
});

describe("requestError", () => {
  it("maps codes to couple-facing lines", () => {
    expect(requestError({ message: "", code: "23505" })).toMatch(/already have an open request/);
    expect(requestError({ message: "", code: "KN403" })).toMatch(/can't take requests yet/);
    expect(requestError({ message: "No new offers left for this vendor.", code: "KN409" })).toBe("No new offers left for this vendor.");
    expect(requestError({ message: "Your new offer needs to be higher than the last one.", code: "22023" })).toMatch(/higher/);
    expect(requestError({ message: "boom" })).toMatch(/couldn't send/);
  });
});

describe("other couple actions", () => {
  it("reoffer, withdraw, respond and message call their functions", async () => {
    const m = mockSb({}, { data: UUID });
    expect((await reofferDirectRequest(m.sb, "u", { requestId: UUID, offer: 3500 })).ok).toBe(true);
    expect((await withdrawDirectRequest(m.sb, "u", { requestId: UUID })).ok).toBe(true);
    expect((await respondToProposal(m.sb, "u", { proposalId: UUID, accept: true })).ok).toBe(true);
    expect((await sendRequestMessage(m.sb, "u", { requestId: UUID, body: "Indoors" })).ok).toBe(true);
    expect(m.called("rpc:reoffer_direct_request", "rpc")[0].args[0]).toMatchObject({ p_request: UUID, p_offer: 3500 });
    expect(m.called("rpc:respond_to_proposal", "rpc")[0].args[0]).toEqual({ p_proposal: UUID, p_accept: true });
  });

  it("rejects an empty message", async () => {
    expect((await sendRequestMessage(mockSb().sb, "u", { requestId: UUID, body: "  " })).ok).toBe(false);
  });

  it("checkOffer passes through the check", async () => {
    const m = mockSb({}, { data: [{ market_price: 2600, source: "metro", vendor_from: 2400, warn: true, threshold_pct: 70 }] });
    const r = await checkOffer(m.sb, "u", { vendorId: UUID, metro: "charlotte-nc", hours: 8, offer: 1500 });
    expect(r.ok && r.data.check?.warn).toBe(true);
  });
});

describe("loadCoupleRequests", () => {
  it("keeps the newest request per vendor and the live package", async () => {
    const vendor = { id: UUID, business_name: "Big Day Story", category: "photographer", vendor_packages: [{ price: 2400 }, { price: 3600 }] };
    const row = (id: string, created: string, extra = {}) => ({
      id,
      vendor_id: UUID,
      status: "declined",
      event_date: "2027-10-16",
      hours: "8.0",
      offer: 2000,
      details: null,
      expires_at: created,
      created_at: created,
      thread_id: null,
      decline_reason: "price",
      decline_note: null,
      reoffer_of: null,
      reoffer_number: 0,
      vendors: vendor,
      vendor_packages: null,
      direct_request_messages: [],
      direct_request_proposals: [],
      ...extra,
    });
    const m = mockSb({
      direct_requests: {
        data: [
          row("new", "2026-12-12T10:00:00Z", {
            status: "proposed",
            reoffer_number: 1,
            direct_request_messages: [
              { id: "m2", sender: "couple", body: "b", created_at: "2026-12-12T11:00:00Z" },
              { id: "m1", sender: "vendor", body: "a", created_at: "2026-12-12T10:30:00Z" },
            ],
            direct_request_proposals: [
              { id: "p0", price: 2600, hours: null, deliverables: [], addons: [], valid_until: "2026-12-19", status: "replaced" },
              { id: "p1", price: 2700, hours: "8", deliverables: ["Two shooters", 3], addons: [], valid_until: "2026-12-19", status: "live" },
            ],
          }),
          row("old", "2026-12-11T10:00:00Z"),
        ],
      },
    });
    const cards = await loadCoupleRequests(m.sb, 2);
    expect(cards).toHaveLength(1);
    expect(cards[0].id).toBe("new");
    expect(cards[0].hours).toBe(8);
    expect(cards[0].vendor.startingPrice).toBe(2400);
    expect(cards[0].newOffersLeft).toBe(1);
    expect(cards[0].messages.map((x) => x.id)).toEqual(["m1", "m2"]);
    expect(cards[0].proposal).toEqual({ id: "p1", price: 2700, hours: 8, deliverables: ["Two shooters"], addons: [], validUntil: "2026-12-19" });
  });
});
