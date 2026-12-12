import { describe, it, expect } from "vitest";
import { requestEmail, type RequestFacts } from "./direct-request-messages";

const f: RequestFacts = {
  vendorName: "Big Day Story",
  coupleFirstName: "Priya",
  eventDate: "2027-10-16",
  hours: 8,
  offer: 3200,
  feeCents: 199,
  declineReason: null,
  declineNote: null,
  proposalPrice: 3400,
  startingPrice: 2400,
  base: "https://www.knotly.net",
};

describe("requestEmail", () => {
  it("tells the vendor about a new request with the fee on the request", () => {
    const m = requestEmail("new_request", f);
    expect(m.to).toBe("vendor");
    expect(m.subject).toBe("Priya requested you for October 16, 2027: 8 hrs, $3,200");
    expect(m.text).toContain("connect for $1.99");
    expect(m.text).toContain("https://www.knotly.net/vendor/dashboard/leads");
  });

  it("follows the fee on the request, not a fixed amount", () => {
    expect(requestEmail("new_request", { ...f, feeCents: 250 }).text).toContain("connect for $2.50");
  });

  it("gives the couple the decline reason, starting price and note", () => {
    const m = requestEmail("declined", { ...f, declineReason: "price", declineNote: "My packages start higher" });
    expect(m.to).toBe("couple");
    expect(m.text).toContain("Offer is below their pricing.");
    expect(m.text).toContain("start at $2,400");
    expect(m.text).toContain('"My packages start higher"');
  });

  it("covers every event", () => {
    for (const e of ["vendor_message", "couple_message", "proposal", "accepted", "package_accepted", "expired", "reminder"] as const) {
      const m = requestEmail(e, f);
      expect(m.subject.length).toBeGreaterThan(5);
      expect(m.text).toContain("https://www.knotly.net/");
    }
    expect(requestEmail("proposal", f).text).toContain("$3,400");
  });
});
