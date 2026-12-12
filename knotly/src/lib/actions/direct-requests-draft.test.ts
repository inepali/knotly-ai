import { describe, it, expect } from "vitest";
import { mockSb, UUID } from "./test-utils";
import { buildDraftInput } from "./direct-requests-draft";

const request = (extra = {}) => ({
  id: UUID,
  vendor_id: "v1",
  status: "sent",
  event_date: "2027-10-16",
  venue: "The Mint",
  guest_count: 150,
  hours: "6",
  offer: 1800,
  details: null,
  vendor_packages: null,
  direct_request_messages: [
    { sender: "vendor", body: "Indoors?", created_at: "2026-12-12T10:00:00Z" },
    { sender: "couple", body: "Yes", created_at: "2026-12-12T11:00:00Z" },
  ],
  ...extra,
});

describe("buildDraftInput", () => {
  it("collects the request, packages and instructions", async () => {
    const m = mockSb(
      {
        direct_requests: { data: request() },
        vendors: { data: { business_name: "Big Day Story", category: "photographer" } },
        vendor_packages: { data: [{ name: "Gold", price: 2400, hours: "8", inclusions: null, active: true }, { name: "Old", price: 900, hours: null, inclusions: [], active: false }] },
        vendor_agent_settings: { data: { agent_custom_instructions: "Be brief." } },
      },
      { data: "Ava" }
    );
    const r = await buildDraftInput(m.sb, "v1", { requestId: UUID, kind: "question" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.agentName).toBe("Ava");
    expect(r.data.packages).toEqual([{ name: "Gold", price: 2400, hours: 8, inclusions: [] }]);
    expect(r.data.request.hours).toBe(6);
    expect(r.data.request.messages).toEqual([
      { from: "vendor", text: "Indoors?" },
      { from: "couple", text: "Yes" },
    ]);
  });

  it("refuses someone else's or a closed request", async () => {
    const other = mockSb({ direct_requests: { data: request({ vendor_id: "v2" }) } });
    expect((await buildDraftInput(other.sb, "v1", { requestId: UUID, kind: "question" })).ok).toBe(false);
    const closed = mockSb({ direct_requests: { data: request({ status: "accepted" }) } });
    expect((await buildDraftInput(closed.sb, "v1", { requestId: UUID, kind: "package" })).ok).toBe(false);
  });
});
