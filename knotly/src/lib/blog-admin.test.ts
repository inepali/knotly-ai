import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeStorage } from "@/lib/storage/fake";
import { mockSb } from "./actions/test-utils";
import { confirmBlogImage, createPost, deletePost, ownImagePaths, publishPost, requestBlogUpload, savePost, uniqueSlug } from "./blog-admin";
import type { BlogPost } from "./blog";

vi.mock("@/lib/storage", () => import("@/lib/storage/fake"));
beforeEach(() => fakeStorage.reset());

const ID = "3f2b1c4d-0000-4000-8000-000000000001";
const ADMIN = "123e4567-e89b-42d3-a456-426614174000";
const IMG = "123e4567-e89b-42d3-a456-426614174000";
const now = new Date("2027-01-10T12:00:00Z");

const post = (over: Partial<BlogPost> = {}): BlogPost => ({
  id: ID,
  slug: "old-slug",
  title: "Old title",
  seo_title: null,
  description: "",
  primary_keyword: null,
  audience: "vendor",
  body_md: "Hello",
  cover_path: null,
  cover_alt: null,
  status: "draft",
  publish_at: null,
  first_published_at: null,
  modified_at: null,
  author_name: "Knotly Team",
  created_at: "2027-01-01T00:00:00Z",
  updated_at: "2027-01-01T00:00:00Z",
  ...over,
});

const save = (over: Record<string, unknown> = {}) => ({ id: ID, title: "New title", slug: "new-slug", audience: "vendor", bodyMd: "Body", ...over });

describe("slugs", () => {
  it("adds -2, -3… when an address is taken", async () => {
    const { sb } = mockSb({ blog_posts: [{ data: [{ id: "x" }] }, { data: [{ id: "y" }] }, { data: [] }] });
    expect(await uniqueSlug(sb, "My Post")).toBe("my-post-3");
  });

  it("creates a draft with an address from the title, and logs it", async () => {
    const { sb, called } = mockSb({ blog_posts: [{ data: [] }, { data: { id: ID } }] });
    const r = await createPost(sb, ADMIN, { title: "Wedding DJ Cost in Charlotte", audience: "couple" });
    expect(r).toEqual({ ok: true, data: { id: ID } });
    expect(called("blog_posts", "insert")[0].args[0]).toMatchObject({ slug: "wedding-dj-cost-in-charlotte", status: "draft", audience: "couple" });
    expect(called("rpc:admin_log", "rpc")).toHaveLength(1);
  });
});

describe("savePost", () => {
  it("refuses an address another post uses", async () => {
    const { sb, called } = mockSb({ blog_posts: [{ data: post() }, { data: [{ id: "other" }] }] });
    const r = await savePost(sb, ADMIN, save(), now);
    expect(r.ok).toBe(false);
    expect(called("blog_posts", "update")).toHaveLength(0);
  });

  it("leaves a redirect when a post that has been live changes address", async () => {
    const live = post({ status: "published", publish_at: "2027-01-04T13:00:00Z", first_published_at: "2027-01-04T13:00:00Z" });
    const { sb, called } = mockSb({ blog_posts: [{ data: live }, { data: [] }, { data: null }] });
    const r = await savePost(sb, ADMIN, save(), now);
    expect(r.ok).toBe(true);
    expect(called("blog_slug_redirects", "upsert")[0].args[0]).toEqual({ old_slug: "old-slug", post_id: ID });
  });

  it("leaves no redirect for a post that was never live (even if scheduled)", async () => {
    const scheduled = post({ status: "published", publish_at: "2027-02-01T13:00:00Z", first_published_at: "2027-02-01T13:00:00Z" });
    const { sb, called } = mockSb({ blog_posts: [{ data: scheduled }, { data: [] }, { data: null }] });
    expect((await savePost(sb, ADMIN, save(), now)).ok).toBe(true);
    expect(called("blog_slug_redirects", "upsert")).toHaveLength(0);
  });

  it("only takes a cover uploaded to this post's folder, and deletes the replaced one", async () => {
    const before = post({ cover_path: `blog/${ID}/${IMG}.webp`, cover_alt: "Old" });
    const other = mockSb({ blog_posts: [{ data: before }] });
    expect((await savePost(other.sb, ADMIN, save({ slug: "old-slug", coverPath: `blog/${IMG}/${IMG}.webp`, coverAlt: "x" }), now)).ok).toBe(false);

    const { sb } = mockSb({ blog_posts: [{ data: before }, { data: null }] });
    const next = `blog/${ID}/${ID}.webp`;
    expect((await savePost(sb, ADMIN, save({ slug: "old-slug", coverPath: next, coverAlt: "New" }), now)).ok).toBe(true);
    expect(fakeStorage.calls).toContain(`remove:sites/blog/${ID}/${IMG}.webp`);
  });

  it("moves the Updated date only for a meaningful update to a live post", async () => {
    const live = post({ status: "published", publish_at: "2027-01-04T13:00:00Z", first_published_at: "2027-01-04T13:00:00Z" });
    const a = mockSb({ blog_posts: [{ data: live }, { data: null }] });
    await savePost(a.sb, ADMIN, save({ slug: "old-slug", meaningfulUpdate: true }), now);
    expect(a.called("blog_posts", "update")[0].args[0]).toMatchObject({ modified_at: now.toISOString() });

    const b = mockSb({ blog_posts: [{ data: live }, { data: null }] });
    await savePost(b.sb, ADMIN, save({ slug: "old-slug" }), now);
    expect((b.called("blog_posts", "update")[0].args[0] as Record<string, unknown>).modified_at).toBeUndefined();
  });
});

describe("publishPost", () => {
  it("publishes now and records when it first went live", async () => {
    const { sb, called } = mockSb({ blog_posts: [{ data: post() }, { data: null }] });
    const r = await publishPost(sb, ADMIN, { id: ID, at: null }, now);
    expect(r.ok).toBe(true);
    expect(called("blog_posts", "update")[0].args[0]).toMatchObject({ status: "published", publish_at: now.toISOString(), first_published_at: now.toISOString() });
  });

  it("schedules a future time, keeping an earlier live date", async () => {
    const was = post({ first_published_at: "2027-01-04T13:00:00Z" });
    const { sb, called } = mockSb({ blog_posts: [{ data: was }, { data: null }] });
    await publishPost(sb, ADMIN, { id: ID, at: "2027-01-18T13:00:00Z" }, now);
    expect(called("blog_posts", "update")[0].args[0]).toMatchObject({ publish_at: "2027-01-18T13:00:00.000Z", first_published_at: "2027-01-04T13:00:00Z" });
  });

  it("won't publish an empty post", async () => {
    const { sb } = mockSb({ blog_posts: [{ data: post({ body_md: "  " }) }] });
    expect((await publishPost(sb, ADMIN, { id: ID }, now)).ok).toBe(false);
  });
});

describe("deletePost", () => {
  const wasLive = post({ first_published_at: "2027-01-04T13:00:00Z", cover_path: `blog/${ID}/${IMG}.webp`, body_md: `![a](/media/sites/blog/${ID}/${ID}.webp)` });

  it("lets only an owner delete a post that has been live", async () => {
    const { sb, called } = mockSb({ blog_posts: [{ data: wasLive }] });
    expect((await deletePost(sb, ADMIN, "admin", { id: ID }, now)).ok).toBe(false);
    expect(called("blog_posts", "delete")).toHaveLength(0);
  });

  it("deletes the post and its own images", async () => {
    const { sb } = mockSb({ blog_posts: [{ data: wasLive }, { data: null }] });
    expect((await deletePost(sb, ADMIN, "owner", { id: ID }, now)).ok).toBe(true);
    expect(fakeStorage.calls).toContain(`remove:sites/blog/${ID}/${IMG}.webp,blog/${ID}/${ID}.webp`);
  });

  it("any admin can delete a draft that was never live", async () => {
    const { sb } = mockSb({ blog_posts: [{ data: post() }, { data: null }] });
    expect((await deletePost(sb, ADMIN, "admin", { id: ID }, now)).ok).toBe(true);
  });

  it("only cleans up files in the post's own folder", () => {
    expect(ownImagePaths(post({ cover_path: `blog/${IMG}/${IMG}.webp`, body_md: "" }))).toEqual([]);
  });
});

describe("uploads", () => {
  it("signs uploads into the post's folder", async () => {
    const { sb } = mockSb({ blog_posts: { data: post() } });
    const r = await requestBlogUpload(sb, { postId: ID, contentType: "image/webp", bytes: 1000 });
    expect(r.ok && r.data.path).toMatch(new RegExp(`^blog/${ID}/[0-9a-f-]{36}\\.webp$`));
    expect(r.ok && r.data.src).toMatch(/^\/media\/sites\/blog\//);
  });

  it("refuses other types, and images from another folder", async () => {
    const { sb } = mockSb({ blog_posts: { data: post() } });
    expect((await requestBlogUpload(sb, { postId: ID, contentType: "image/svg+xml", bytes: 10 })).ok).toBe(false);
    expect((await confirmBlogImage(sb, { postId: ID, path: `blog/${IMG}/${IMG}.webp` })).ok).toBe(false);
    expect(await confirmBlogImage(sb, { postId: ID, path: `blog/${ID}/${IMG}.webp` })).toEqual({ ok: true, data: { src: `/media/sites/blog/${ID}/${IMG}.webp` } });
  });
});
