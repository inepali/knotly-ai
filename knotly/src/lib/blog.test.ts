import { describe, expect, it } from "vitest";
import { SavePostInput, excerpt, hasKeyword, splitKeywords, isLivePost, isoToNyLocal, nyLocalToIso, postStatus, postTitleTag, seoChecks, slugify, wasEverLive } from "./blog";

const now = new Date("2027-01-05T00:00:00Z");

describe("live and status", () => {
  it("is live only when published and its time has come", () => {
    expect(isLivePost({ status: "published", publish_at: "2027-01-04T13:00:00Z" }, now)).toBe(true);
    expect(isLivePost({ status: "published", publish_at: "2027-02-01T00:00:00Z" }, now)).toBe(false);
    expect(isLivePost({ status: "draft", publish_at: "2027-01-01T00:00:00Z" }, now)).toBe(false);
    expect(isLivePost({ status: "archived", publish_at: "2027-01-01T00:00:00Z" }, now)).toBe(false);
    expect(isLivePost({ status: "published", publish_at: null }, now)).toBe(false);
  });

  it("labels draft, scheduled, live and archived", () => {
    expect(postStatus({ status: "draft", publish_at: null }, now)).toBe("draft");
    expect(postStatus({ status: "published", publish_at: "2027-02-01T00:00:00Z" }, now)).toBe("scheduled");
    expect(postStatus({ status: "published", publish_at: "2027-01-01T00:00:00Z" }, now)).toBe("live");
    expect(postStatus({ status: "archived", publish_at: null }, now)).toBe("archived");
  });

  it("knows whether a post has ever been live", () => {
    expect(wasEverLive({ first_published_at: null }, now)).toBe(false);
    expect(wasEverLive({ first_published_at: "2027-02-01T00:00:00Z" }, now)).toBe(false); // only scheduled
    expect(wasEverLive({ first_published_at: "2027-01-01T00:00:00Z" }, now)).toBe(true);
  });
});

describe("slugs and titles", () => {
  it("slugifies titles", () => {
    expect(slugify("How Much Does a Wedding Photographer Cost? (2027)")).toBe("how-much-does-a-wedding-photographer-cost-2027");
    expect(slugify("Rock & Roll Bride’s Guide")).toBe("rock-and-roll-brides-guide");
    expect(slugify("!!!")).toBe("post");
    expect(slugify("word ".repeat(40)).length).toBeLessThanOrEqual(80);
  });

  it("adds | Knotly to the title tag only when it fits in 60 characters", () => {
    expect(postTitleTag({ title: "Wedding DJ Cost in Charlotte", seo_title: null })).toBe("Wedding DJ Cost in Charlotte | Knotly");
    expect(postTitleTag({ title: "Long", seo_title: "x".repeat(55) })).toBe("x".repeat(55));
  });
});

describe("New York time", () => {
  it("converts both ways across daylight saving", () => {
    expect(nyLocalToIso("2027-01-04T08:00")).toBe("2027-01-04T13:00:00.000Z");
    expect(nyLocalToIso("2027-07-05T08:00")).toBe("2027-07-05T12:00:00.000Z");
    expect(isoToNyLocal("2027-07-05T12:00:00.000Z")).toBe("2027-07-05T08:00");
    expect(nyLocalToIso("not a date")).toBeNull();
    expect(nyLocalToIso("2027-13-01T08:00")).toBeNull();
  });
});

describe("SEO checks", () => {
  const good = {
    title: "How to Get Wedding Clients in Charlotte",
    description: "Seven ways Charlotte wedding vendors learn how to get wedding clients: Google profile, referrals, venues, styled shoots and free lead platforms.",
    primary_keyword: "How to get wedding clients",
    slug: "how-to-get-wedding-clients",
    body_md: `If you're wondering how to get wedding clients, start here. ${"More words here. ".repeat(270)}\n\n## How to get wedding clients from venues\n\nSee [vendor leads](/for-vendors).`,
  };
  const failing = (p: Parameters<typeof seoChecks>[0]) => seoChecks(p).filter((c) => !c.ok).map((c) => c.id);

  it("passes a well-built post", () => {
    expect(failing(good)).toEqual([]);
  });

  it("flags each problem on its own", () => {
    expect(failing({ ...good, primary_keyword: "" })).toEqual(expect.arrayContaining(["keyword", "title_keyword", "desc_keyword", "intro_keyword", "h2_keyword"]));
    expect(failing({ ...good, title: "x".repeat(61) })).toEqual(["title_length", "title_keyword"]);
    expect(failing({ ...good, seo_title: "How to get wedding clients" })).toEqual([]);
    expect(failing({ ...good, description: "Too short, how to get wedding clients." })).toEqual(["desc_length"]);
    expect(failing({ ...good, body_md: good.body_md.replace("[vendor leads](/for-vendors)", "[x](https://example.com)") })).toEqual(["internal_link"]);
    expect(failing({ ...good, body_md: `${good.body_md}\n\n![](/media/sites/blog/123e4567-e89b-42d3-a456-426614174000/123e4567-e89b-42d3-a456-426614174000.webp)` })).toEqual(["image_alt"]);
    expect(failing({ ...good, body_md: `${good.body_md}\n\n![a photo](https://elsewhere.com/x.jpg)` })).toEqual(["image_alt"]);
    expect(failing({ ...good, cover_path: "blog/123e4567-e89b-42d3-a456-426614174000/x.webp", cover_alt: "" })).toEqual(["cover_alt"]);
    expect(failing({ ...good, slug: "Bad Slug" })).toEqual(["slug"]);
    expect(failing({ ...good, body_md: "how to get wedding clients\n\n## How to get wedding clients\n\n[a](/faq)" })).toEqual(["length"]);
  });

  it("checks the first of several comma-separated keywords", () => {
    expect(splitKeywords("how to get wedding clients, wedding vendor marketing charlotte")).toEqual({
      main: "how to get wedding clients",
      supporting: ["wedding vendor marketing charlotte"],
    });
    expect(splitKeywords("  ")).toEqual({ main: "", supporting: [] });
    expect(failing({ ...good, primary_keyword: "How to get wedding clients, wedding vendor marketing charlotte" })).toEqual([]);
  });

  it("matches keywords as whole words, ignoring case and punctuation", () => {
    expect(hasKeyword("Wedding DJ's cost in 2027!", "wedding djs cost")).toBe(true);
    expect(hasKeyword("weddingdj cost", "wedding dj")).toBe(false);
    expect(hasKeyword("anything", "")).toBe(false);
  });
});

describe("input and excerpts", () => {
  it("validates the editor's save", () => {
    const base = { id: "123e4567-e89b-42d3-a456-426614174000", title: "T", slug: "t", audience: "vendor" };
    expect(SavePostInput.safeParse(base).success).toBe(true);
    expect(SavePostInput.safeParse({ ...base, slug: "Has Spaces" }).success).toBe(false);
    expect(SavePostInput.safeParse({ ...base, slug: "a--b" }).success).toBe(false);
    expect(SavePostInput.safeParse({ ...base, coverPath: "123e4567-e89b-42d3-a456-426614174000/x.webp" }).success).toBe(false);
    expect(SavePostInput.parse({ ...base, seoTitle: "  " }).seoTitle).toBeNull();
  });

  it("uses the description, else the first real paragraph, cut on a word", () => {
    expect(excerpt({ description: "Short.", body_md: "" })).toBe("Short.");
    const e = excerpt({ description: "", body_md: `## Heading\n\n${"Lorem ipsum dolor sit amet, ".repeat(20)}` }, 60);
    expect(e.endsWith("…")).toBe(true);
    expect(e.length).toBeLessThanOrEqual(61);
  });
});
