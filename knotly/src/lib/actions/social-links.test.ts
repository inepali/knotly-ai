import { describe, expect, it, vi } from "vitest";
import { addSocialLink, removeSocialLink } from "./social-links";
import { mockSb, UUID } from "./test-utils";

describe("addSocialLink", () => {
  it("cleans a pasted link and saves it as added", async () => {
    const { sb, called } = mockSb({ vendor_social_links: [{ count: 2 }, { data: { id: "l1", platform: "instagram", status: "added" } }] });
    const r = await addSocialLink(sb, "v1", { url: "https://www.instagram.com/ink.ivory/?igsh=x" });
    expect(r.ok).toBe(true);
    expect(called("vendor_social_links", "insert")[0].args[0]).toEqual({
      vendor_id: "v1",
      platform: "instagram",
      url: "https://www.instagram.com/ink.ivory",
      handle: "@ink.ivory",
    });
  });

  it("refuses a link for the wrong platform without saving", async () => {
    const { sb, called } = mockSb({ vendor_social_links: { count: 0 } });
    const r = await addSocialLink(sb, "v1", { platform: "tiktok", url: "https://instagram.com/x" });
    expect(r).toEqual({ ok: false, error: "That isn't a TikTok address." });
    expect(called("vendor_social_links", "insert")).toHaveLength(0);
  });

  it("stops at 12 links", async () => {
    const { sb } = mockSb({ vendor_social_links: { count: 12 } });
    expect(await addSocialLink(sb, "v1", { url: "https://yelp.com/biz/x" })).toEqual({ ok: false, error: "You can add up to 12 links." });
  });

  it("looks the Google business up on the server and keeps only its id and label", async () => {
    const { sb, called } = mockSb({ vendor_social_links: [{ count: 0 }, { data: { id: "g1" } }] });
    const lookupPlace = vi.fn(async () => ({ placeId: "ChIJabcdefghij", label: "Big Day Story, Charlotte, NC" }));
    const r = await addSocialLink(sb, "v1", { platform: "google", placeId: "ChIJabcdefghij", placesSession: "sess12345" }, { lookupPlace });
    expect(r.ok).toBe(true);
    expect(lookupPlace).toHaveBeenCalledWith("ChIJabcdefghij", "venue", "sess12345");
    expect(called("vendor_social_links", "insert")[0].args[0]).toEqual({
      vendor_id: "v1",
      platform: "google",
      place_id: "ChIJabcdefghij",
      label: "Big Day Story, Charlotte, NC",
    });
  });

  it("explains a duplicate", async () => {
    const { sb } = mockSb({ vendor_social_links: [{ count: 1 }, { error: { message: "dup", code: "23505" } as never }] });
    expect(await addSocialLink(sb, "v1", { url: "https://yelp.com/biz/x" })).toEqual({ ok: false, error: "You've already added that one." });
  });
});

describe("removeSocialLink", () => {
  it("removes the vendor's own link", async () => {
    const { sb, called } = mockSb({ vendor_social_links: { data: [{ id: UUID }] } });
    expect(await removeSocialLink(sb, "v1", { id: UUID })).toEqual({ ok: true, data: { removed: UUID } });
    expect(called("vendor_social_links", "eq").map((c) => c.args)).toEqual([["id", UUID], ["vendor_id", "v1"]]);
  });
  it("says not found for someone else's link", async () => {
    const { sb } = mockSb({ vendor_social_links: { data: [] } });
    expect(await removeSocialLink(sb, "v1", { id: UUID })).toEqual({ ok: false, error: "Link not found." });
  });
});
