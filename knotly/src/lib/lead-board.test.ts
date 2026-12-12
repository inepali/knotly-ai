import { describe, expect, it } from "vitest";
import { formatWeddingDate, listLeadBoard, telHref, toLeadBoardRow } from "./lead-board";
import { mockSb } from "./actions/test-utils";

const base = {
  thread_id: "t1",
  origin: "post",
  thread_status: "quoted",
  category: "photographer",
  received_at: "2026-12-10T15:00:00Z",
  couple_names: " Priya & Sam ",
  wedding_date: "2027-10-16",
  location: "Charlotte, NC",
  venue: "The Foundry",
  stage: "new",
  revealed_at: null,
  contact_name: null,
  phone: null,
  email: null,
};

describe("toLeadBoardRow", () => {
  it("shows a new lead's wedding only", () => {
    const r = toLeadBoardRow({ ...base, phone: "+17045550100", email: "leak@test.invalid" });
    expect(r).toMatchObject({ stage: "new", coupleNames: "Priya & Sam", venue: "The Foundry", contact: null, revealedAt: null });
  });

  it("adds contact details once the couple opened the estimate", () => {
    const r = toLeadBoardRow({
      ...base,
      stage: "prospect",
      revealed_at: "2026-12-11T10:00:00Z",
      contact_name: "Priya Shah",
      phone: "+17045550100",
      email: "priya@test.invalid",
    });
    expect(r.stage).toBe("prospect");
    expect(r.revealedAt).toBe("2026-12-11T10:00:00Z");
    expect(r.contact).toEqual({ name: "Priya Shah", phone: "+17045550100", email: "priya@test.invalid" });
  });

  it("treats an unknown stage as new", () => {
    expect(toLeadBoardRow({ ...base, stage: "other", email: "x@test.invalid" }).contact).toBeNull();
  });
});

describe("listLeadBoard", () => {
  it("calls vendor_lead_board and maps rows", async () => {
    const { sb, calls } = mockSb({}, { data: [base] });
    const res = await listLeadBoard(sb);
    expect(calls[0]).toMatchObject({ table: "rpc:vendor_lead_board" });
    expect(res.ok && res.data[0].threadId).toBe("t1");
  });

  it("passes database errors through", async () => {
    const { sb } = mockSb({}, { error: { message: "boom" } });
    expect(await listLeadBoard(sb)).toEqual({ ok: false, error: "boom" });
  });
});

describe("formatting", () => {
  it("keeps the wedding date on its day", () => {
    expect(formatWeddingDate("2027-10-16")).toBe("Sat, Oct 16, 2027");
    expect(formatWeddingDate(null)).toBeNull();
  });

  it("builds tel links", () => {
    expect(telHref("(704) 555-0100")).toBe("tel:7045550100");
    expect(telHref("+1 704 555 0100")).toBe("tel:+17045550100");
  });
});
