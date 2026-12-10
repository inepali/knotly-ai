import { describe, it, expect, vi } from "vitest";
import { sendContactMessage } from "./contact";
import { mockSb } from "./test-utils";

const good = { name: "Olivia Bennett", email: "Olivia@Example.com ", contactType: "couple", subject: "Question", message: "Do you cover Rock Hill weddings?" };
const deps = (over: Partial<Parameters<typeof sendContactMessage>[2]> = {}) => ({
  takeQuota: vi.fn(async () => true),
  sendEmail: vi.fn(async () => {}),
  ipHash: "abc",
  userId: null,
  ...over,
});

describe("sendContactMessage", () => {
  it("saves the message, emails support with Reply-To the sender, and marks it emailed", async () => {
    const { sb, called } = mockSb({ contact_messages: [{ data: { id: "m1" } }, { data: null }] });
    const d = deps();
    const r = await sendContactMessage(sb, good, d);
    expect(r.ok).toBe(true);
    expect(called("contact_messages", "insert")[0].args[0]).toMatchObject({ email: "olivia@example.com", contact_type: "couple", ip_hash: "abc" });
    expect(d.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ replyTo: "olivia@example.com", subject: "[Contact · Planning my wedding] Question" }));
    expect(called("contact_messages", "update")[0].args[0]).toEqual({ emailed: true });
  });

  it("still succeeds when the email fails (the message is saved)", async () => {
    const { sb, called } = mockSb({ contact_messages: { data: { id: "m1" } } });
    const r = await sendContactMessage(sb, good, deps({ sendEmail: vi.fn(async () => { throw new Error("down"); }) }));
    expect(r.ok).toBe(true);
    expect(called("contact_messages", "update")).toHaveLength(0);
  });

  it("pretends to succeed for bots that fill the honeypot, and saves nothing", async () => {
    const { sb, called } = mockSb({});
    const d = deps();
    const r = await sendContactMessage(sb, { ...good, website: "http://spam" }, d);
    expect(r.ok).toBe(true);
    expect(called("contact_messages", "insert")).toHaveLength(0);
    expect(d.takeQuota).not.toHaveBeenCalled();
  });

  it("stops after the daily cap", async () => {
    const { sb, called } = mockSb({});
    const r = await sendContactMessage(sb, good, deps({ takeQuota: vi.fn(async () => false) }));
    expect(r.ok).toBe(false);
    expect(called("contact_messages", "insert")).toHaveLength(0);
  });

  it("validates the fields", async () => {
    const { sb } = mockSb({});
    expect((await sendContactMessage(sb, { ...good, email: "nope" }, deps())).ok).toBe(false);
    expect((await sendContactMessage(sb, { ...good, contactType: "hack" }, deps())).ok).toBe(false);
    expect((await sendContactMessage(sb, { ...good, message: "hi" }, deps())).ok).toBe(false);
    expect((await sendContactMessage(sb, { ...good, name: " " }, deps())).ok).toBe(false);
  });
});
