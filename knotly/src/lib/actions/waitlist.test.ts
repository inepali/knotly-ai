import { describe, expect, it, vi } from "vitest";
import { joinWaitlist } from "./waitlist";
import type { Sb } from "./result";

function db(error: { code: string; message: string } | null = null) {
  const insert = vi.fn(async () => ({ error }));
  return { sb: { from: () => ({ insert }) } as unknown as Sb, insert };
}

describe("joinWaitlist", () => {
  it("saves a couple with a lowercase email", async () => {
    const { sb, insert } = db();
    const r = await joinWaitlist(sb, { email: " Ana@Example.COM ", weddingDate: "2027-06-12", city: "Charlotte" });
    expect(r).toEqual({ ok: true, data: { joined: true } });
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "couple", email: "ana@example.com", wedding_date: "2027-06-12", city: "Charlotte" })
    );
  });

  it("keeps the vendor type and vendor page a couple came from, and rejects a bad vendor id", async () => {
    const { sb, insert } = db();
    const id = "374b5136-0c8f-4a82-b4cd-747bfcf6fc50";
    await joinWaitlist(sb, { email: "a@b.co", category: "photographer", vendorId: id, source: "vendor_page" });
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ category: "photographer", vendor_id: id, source: "vendor_page" }));
    expect((await joinWaitlist(sb, { email: "a@b.co", vendorId: "nope" })).ok).toBe(false);
  });

  it("answers the same when the email is already on the list", async () => {
    const { sb } = db({ code: "23505", message: "duplicate" });
    expect((await joinWaitlist(sb, { email: "a@b.co" })).ok).toBe(true);
  });

  it("rejects a bad email, and a filled honeypot", async () => {
    const { sb, insert } = db();
    expect((await joinWaitlist(sb, { email: "nope" })).ok).toBe(false);
    expect((await joinWaitlist(sb, { email: "a@b.co", website: "spam.example" })).ok).toBe(false);
    expect(insert).not.toHaveBeenCalled();
  });

  it("reports other database errors", async () => {
    const { sb } = db({ code: "XX000", message: "boom" });
    expect((await joinWaitlist(sb, { email: "a@b.co" })).ok).toBe(false);
  });
});
