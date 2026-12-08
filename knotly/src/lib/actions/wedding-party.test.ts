import { describe, it, expect } from "vitest";
import { deletePartyMember, loadWeddingParty, savePartyMember } from "./wedding-party";
import { mockSb, UUID } from "./test-utils";
import { partyMailto, partySideLabels, sortMembers, type PartyMember } from "@/lib/wedding-party";

const project = { couple_projects: { data: { id: "p1", partner_names: "Emma & Jake" } } };
const member = (o: Partial<PartyMember>): PartyMember => ({
  id: UUID,
  name: "Sarah Williams",
  side: "a",
  position: null,
  email: null,
  phone: null,
  notes: null,
  sort: 0,
  ...o,
});

describe("partySideLabels", () => {
  it("uses the couple's names, else the reference labels", () => {
    expect(partySideLabels("Emma & Jake")).toEqual({ a: "Emma's Side", b: "Jake's Side", both: "Both" });
    expect(partySideLabels(null)).toEqual({ a: "Bride's Side", b: "Groom's Side", both: "Both" });
  });
});

describe("sortMembers", () => {
  it("puts honor positions first, then the reference order", () => {
    const sorted = sortMembers([
      member({ name: "No position" }),
      member({ name: "Ann", position: "Bridesmaid" }),
      member({ name: "Mia", position: "Maid of Honor" }),
      member({ name: "Tom", position: "Usher" }),
    ]);
    expect(sorted.map((m) => m.name)).toEqual(["Mia", "Ann", "Tom", "No position"]);
  });
});

describe("partyMailto", () => {
  it("is null with nobody to share", () => {
    expect(partyMailto([], partySideLabels(null), null)).toBeNull();
  });
  it("addresses members with an email and lists everyone", () => {
    const href = partyMailto(
      [member({ email: "sarah@x.com", position: "Maid of Honor" }), member({ name: "Rob", side: "b", position: "Best Man" })],
      partySideLabels("Emma & Jake"),
      "Emma & Jake"
    )!;
    expect(href.startsWith("mailto:sarah%40x.com?subject=")).toBe(true);
    const body = decodeURIComponent(href.split("&body=")[1]);
    expect(body).toContain("Emma's Side\n- Sarah Williams (Maid of Honor) · sarah@x.com");
    expect(body).toContain("Jake's Side\n- Rob (Best Man)");
  });
});

describe("savePartyMember", () => {
  it("needs a name and a known position", async () => {
    expect((await savePartyMember(mockSb(project).sb, "u1", { name: " ", side: "a" })).ok).toBe(false);
    expect((await savePartyMember(mockSb(project).sb, "u1", { name: "Sarah", side: "a", position: "Officiant" })).ok).toBe(false);
  });

  it("adds a member to their wedding, clearing empty fields", async () => {
    const { sb, called } = mockSb({ ...project, wedding_party_members: [{ count: 2 }, { data: member({}) }] });
    const r = await savePartyMember(sb, "u1", { name: " Sarah Williams ", side: "a", position: "Maid of Honor", email: "", notes: "Best friend" });
    expect(r.ok).toBe(true);
    expect(called("wedding_party_members", "insert")[0].args[0]).toEqual({
      name: "Sarah Williams",
      side: "a",
      position: "Maid of Honor",
      email: null,
      phone: null,
      notes: "Best friend",
      project_id: "p1",
      sort: 2,
    });
  });

  it("stops at the limit", async () => {
    const { sb } = mockSb({ ...project, wedding_party_members: { count: 50 } });
    expect(await savePartyMember(sb, "u1", { name: "One more", side: "b" })).toEqual({
      ok: false,
      error: "Your wedding party can have up to 50 members.",
    });
  });

  it("edits only within their wedding", async () => {
    const { sb, called } = mockSb({ ...project, wedding_party_members: { data: [] } });
    const r = await savePartyMember(sb, "u1", { id: UUID, name: "Sarah", side: "both" });
    expect(r).toEqual({ ok: false, error: "That member isn't in your wedding party." });
    expect(called("wedding_party_members", "eq").map((c) => c.args)).toEqual([
      ["id", UUID],
      ["project_id", "p1"],
    ]);
  });
});

describe("deletePartyMember", () => {
  it("removes a member of their wedding", async () => {
    const { sb } = mockSb({ ...project, wedding_party_members: { data: [{ id: UUID }] } });
    expect(await deletePartyMember(sb, "u1", { id: UUID })).toEqual({ ok: true, data: { removed: UUID } });
  });
});

describe("loadWeddingParty", () => {
  it("is empty before the wedding is saved", async () => {
    expect(await loadWeddingParty(mockSb({ couple_projects: { data: null } }).sb, "u1")).toEqual({ project: null, members: [] });
  });
});
