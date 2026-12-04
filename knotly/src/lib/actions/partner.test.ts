import { describe, expect, it, vi } from "vitest";
import { acceptPartnerInvite, hashInviteToken, invitePartner, isInviteToken, maskEmail, newInviteToken } from "./partner";
import { mockSb } from "./test-utils";

describe("tokens", () => {
  it("are 43 URL-safe characters and hash to hex", () => {
    const t = newInviteToken();
    expect(isInviteToken(t)).toBe(true);
    expect(hashInviteToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(isInviteToken("short")).toBe(false);
  });
  it("masks emails", () => expect(maskEmail("jake@gmail.com")).toBe("j***@gmail.com"));
});

describe("invitePartner", () => {
  const deps = (send = vi.fn(async () => ({}))) => ({ send, baseUrl: "https://www.knotly.net/", inviterName: "Emma", names: "Emma & Jake" });

  it("validates the email", async () => {
    expect((await invitePartner(mockSb({}).sb, { email: "nope" }, deps())).ok).toBe(false);
  });

  it("stores only the hash and emails the link", async () => {
    const d = deps();
    const { sb, called } = mockSb({}, { data: "id1" });
    const r = await invitePartner(sb, { name: "Jake", email: "Jake@Gmail.com" }, d);
    expect(r).toEqual({ ok: true, data: { email: "jake@gmail.com" } });
    const args = called("rpc:partner_invite_create", "rpc")[0].args[0] as { p_token_hash: string };
    expect(args.p_token_hash).toMatch(/^[0-9a-f]{64}$/);
    const link = (d.send.mock.calls[0] as unknown[])[1] as string;
    expect(link).toMatch(/^https:\/\/www\.knotly\.net\/join-wedding\/[A-Za-z0-9_-]{43}$/);
    expect(hashInviteToken(link.split("/").pop()!)).toBe(args.p_token_hash);
  });

  it("passes database refusals through", async () => {
    const { sb } = mockSb({}, { error: { message: "Your partner already has access." } });
    expect(await invitePartner(sb, { email: "j@x.com" }, deps())).toEqual({ ok: false, error: "Your partner already has access." });
  });
});

describe("acceptPartnerInvite", () => {
  const T = "a".repeat(43);
  it("explains each refusal", async () => {
    expect(await acceptPartnerInvite(mockSb({}, { data: "wrong_email" }).sb, "u1", T)).toEqual({
      ok: false,
      error: "This invite was sent to a different email. Sign in with the invited email.",
    });
    expect((await acceptPartnerInvite(mockSb({}, { data: "ok" }).sb, "u1", T)).ok).toBe(true);
    expect((await acceptPartnerInvite(mockSb({}).sb, "u1", "bad")).ok).toBe(false);
  });
});
