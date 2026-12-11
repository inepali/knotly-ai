import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { messageSide, toItem, type MailRow } from "./mailbox";

const row = (sender: string, type?: string, read_at: string | null = null): MailRow => ({
  id: "m1",
  thread_id: "t1",
  sender,
  status: "sent",
  subject: null,
  body: "Hi",
  created_at: "2026-12-11T00:00:00Z",
  read_at,
  payload: type ? { type } : null,
  threads: { vendor_id: "v1", vendors: { business_name: "Greenville Glam Studio" }, couple_projects: { partner_names: "Emma & Jake" } },
});

describe("whose side a message speaks for", () => {
  it("puts Knotly's own messages on the side that sent them", () => {
    expect(messageSide("system", "holding_reply")).toBe("vendor");
    expect(messageSide("system", "project_post")).toBe("couple");
    expect(messageSide("system", "public_chat_transcript")).toBe("couple");
    expect(messageSide("system", undefined)).toBe("system");
    expect(messageSide("vendor_agent", undefined)).toBe("vendor");
  });
});

describe("new messages", () => {
  it("a vendor's holding reply is new to the couple until opened, never to the vendor", () => {
    expect(toItem(row("system", "holding_reply"), "couple")).toMatchObject({ folder: "inbox", isNew: true });
    expect(toItem(row("system", "holding_reply", "2026-12-11T01:00:00Z"), "couple").isNew).toBe(false);
    expect(toItem(row("system", "holding_reply"), "vendor")).toMatchObject({ folder: "sent", isNew: false });
  });

  it("the couple's own chat transcript or posted wedding is never new to them, but is to the vendor", () => {
    for (const type of ["public_chat_transcript", "project_post"]) {
      expect(toItem(row("system", type), "couple")).toMatchObject({ folder: "sent", isNew: false });
      expect(toItem(row("system", type), "vendor")).toMatchObject({ folder: "inbox", isNew: true });
    }
  });
});
