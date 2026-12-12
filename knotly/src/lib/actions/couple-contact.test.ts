import { describe, expect, it, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({
  get supabaseAdmin() {
    return h.admin;
  },
}));

import { PARTNER_PHONE_REQUIRED, PHONE_REQUIRED, requireWeddingPhone, saveWeddingContact } from "./couple-contact";
import { mockSb } from "./test-utils";

const row = (o: Record<string, unknown> = {}) => ({
  is_owner: true,
  has_phone: true,
  phone: "+17045550100",
  no_text: false,
  no_call: false,
  phone_verified: false,
  ...o,
});

beforeEach(() => {
  h.admin = mockSb().sb;
});

describe("requireWeddingPhone", () => {
  it("passes when the owner's phone is on file", async () => {
    const { sb, calls } = mockSb({}, { data: [row()] });
    expect((await requireWeddingPhone(sb)).ok).toBe(true);
    expect(calls[0]).toMatchObject({ table: "rpc:my_wedding_contact" });
  });

  it("has no way around a missing phone for the owner", async () => {
    const { sb } = mockSb({}, { data: [row({ has_phone: false, phone: null, no_text: true, no_call: true })] });
    expect(await requireWeddingPhone(sb)).toEqual({ ok: false, error: PHONE_REQUIRED });
  });

  it("tells the partner the owner must add it", async () => {
    const { sb } = mockSb({}, { data: [row({ is_owner: false, has_phone: false, phone: null })] });
    expect(await requireWeddingPhone(sb)).toEqual({ ok: false, error: PARTNER_PHONE_REQUIRED });
  });

  it("needs a wedding first", async () => {
    const { sb } = mockSb({}, { data: [] });
    expect((await requireWeddingPhone(sb)).ok).toBe(false);
  });
});

describe("saveWeddingContact", () => {
  it("requires a valid phone", async () => {
    const { sb, calls } = mockSb({}, { data: [row()] });
    expect((await saveWeddingContact(sb, "u1", { phone: "" })).ok).toBe(false);
    expect((await saveWeddingContact(sb, "u1", { phone: "12345" })).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("saves the owner's phone as E.164 with their choices", async () => {
    const { sb, called } = mockSb({ profiles: { data: null } }, { data: [row()] });
    const r = await saveWeddingContact(sb, "u1", { phone: "(704) 555-0199", noText: true });
    expect(r).toEqual({ ok: true, data: { phone: "+17045550199", noText: true, noCall: false } });
    expect(called("profiles", "update")[0].args[0]).toEqual({ phone: "+17045550199", contact_no_text: true, contact_no_call: false });
  });

  it("won't let the partner change the owner's contact", async () => {
    const { sb, called } = mockSb({}, { data: [row({ is_owner: false, phone: null })] });
    expect((await saveWeddingContact(sb, "u2", { phone: "7045550199" })).ok).toBe(false);
    expect(called("profiles", "update")).toHaveLength(0);
  });

  it("clears phone_verified when a verified number is replaced", async () => {
    const admin = mockSb({ profiles: { data: null } });
    h.admin = admin.sb;
    const { sb } = mockSb({ profiles: { data: null } }, { data: [row({ phone_verified: true })] });
    await saveWeddingContact(sb, "u1", { phone: "7045550199" });
    expect(admin.called("profiles", "update")[0].args[0]).toEqual({ phone_verified: false });
  });

  it("keeps phone_verified when the number is unchanged", async () => {
    const admin = mockSb();
    h.admin = admin.sb;
    const { sb } = mockSb({ profiles: { data: null } }, { data: [row({ phone_verified: true })] });
    await saveWeddingContact(sb, "u1", { phone: "+17045550100", noCall: true });
    expect(admin.called("profiles", "update")).toHaveLength(0);
  });
});
