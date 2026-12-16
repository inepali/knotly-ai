// src/lib/blog-admin.ts — Admin → Blog writes (admin-blog-spec.md §4). Every function takes the
// service-role client; the server actions check the admin first. Each change goes to admin_log.
// Any admin can create, edit, schedule, publish, unpublish and archive. Deleting a post that has
// ever been live is owner-only (its address may be linked from Google and other sites).
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./actions/result";
import { removeObjects, uploadProblem, uploadTicket, verifyUpload } from "@/lib/storage";
import { DEFAULT_AUTHOR, POST_COLS, SavePostInput, isLivePost, slugify, wasEverLive, type BlogAudience, type BlogPost } from "./blog";
import { BLOG_IMAGE_SRC, images, parseMarkdown } from "./markdown";

export type AdminPostRow = Pick<BlogPost, "id" | "slug" | "title" | "audience" | "status" | "publish_at" | "first_published_at" | "updated_at" | "primary_keyword">;

async function audit(admin: Sb, adminId: string, action: string, id: string, before: unknown, after: unknown) {
  const { error } = await admin.rpc("admin_log", {
    p_admin: adminId,
    p_action: action,
    p_target_type: "blog_post",
    p_target_id: id,
    p_reason: null,
    p_before: before ?? null,
    p_after: after ?? null,
    p_approved_by: null,
  });
  if (error) console.error("[blog] admin_log", error.message);
}

/** Every post, newest change first. [] if the migration hasn't run yet. */
export async function listPostsAdmin(admin: Sb): Promise<AdminPostRow[]> {
  const { data, error } = await admin
    .from("blog_posts")
    .select("id, slug, title, audience, status, publish_at, first_published_at, updated_at, primary_keyword")
    .order("updated_at", { ascending: false });
  if (error) return [];
  return (data ?? []) as AdminPostRow[];
}

export async function loadPostAdmin(admin: Sb, id: string): Promise<BlogPost | null> {
  if (!z.string().uuid().safeParse(id).success) return null;
  const { data } = await admin.from("blog_posts").select(POST_COLS).eq("id", id).maybeSingle();
  return (data as BlogPost | null) ?? null;
}

/** Is this address free (no other post uses it)? */
async function slugTaken(admin: Sb, slug: string, exceptId?: string) {
  let q = admin.from("blog_posts").select("id").eq("slug", slug);
  if (exceptId) q = q.neq("id", exceptId);
  const { data } = await q.limit(1);
  return ((data ?? []) as unknown[]).length > 0;
}

/** "my-post", or "my-post-2", "my-post-3"… if taken. */
export async function uniqueSlug(admin: Sb, base: string, exceptId?: string) {
  const root = slugify(base).slice(0, 74).replace(/-+$/, "") || "post";
  for (let n = 1; n < 50; n++) {
    const s = n === 1 ? root : `${root}-${n}`;
    if (!(await slugTaken(admin, s, exceptId))) return s;
  }
  return `${root}-${randomUUID().slice(0, 6)}`;
}

const CreateInput = z.object({
  title: z.string().trim().min(1, "Add a title.").max(120, "Keep the title under 121 characters."),
  audience: z.enum(["vendor", "couple", "both"]).default("couple"),
  primaryKeyword: z
    .string()
    .trim()
    .max(80)
    .nullish()
    .transform((v) => v || null),
});

/** A new draft with an address made from the title. */
export async function createPost(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(CreateInput, input);
  if (!p.ok) return p;
  const slug = await uniqueSlug(admin, p.data.title);
  const row = {
    title: p.data.title,
    slug,
    audience: p.data.audience as BlogAudience,
    primary_keyword: p.data.primaryKeyword,
    author_name: DEFAULT_AUTHOR,
    status: "draft",
    created_by: adminId,
    updated_by: adminId,
  };
  const { data, error } = await admin.from("blog_posts").insert(row).select("id").single();
  if (error || !data) return fail(error?.message ?? "Couldn't create the post.");
  const id = (data as { id: string }).id;
  await audit(admin, adminId, "blog_post_create", id, null, row);
  return ok({ id });
}

/** Storage paths of a post's own images (cover and body), for cleanup. */
export function ownImagePaths(post: Pick<BlogPost, "id" | "cover_path" | "body_md">) {
  const prefix = `blog/${post.id}/`;
  const body = images(parseMarkdown(post.body_md)).map((i) => i.src.replace(/^\/media\/sites\//, ""));
  return [...new Set([post.cover_path, ...body].filter((x): x is string => !!x && x.startsWith(prefix)))];
}

/** Save the editor's fields. Works on drafts, scheduled, live and archived posts. */
export async function savePost(admin: Sb, adminId: string, input: unknown, now = new Date()) {
  const p = parseInput(SavePostInput, input);
  if (!p.ok) return p;
  const i = p.data;
  const before = await loadPostAdmin(admin, i.id);
  if (!before) return fail("That post doesn't exist anymore.");

  if (i.slug !== before.slug && (await slugTaken(admin, i.slug, i.id))) return fail("slug: Another post already uses that address.");

  // A new cover must be an upload in this post's folder, and really there.
  if (i.coverPath && i.coverPath !== before.cover_path) {
    if (!i.coverPath.startsWith(`blog/${i.id}/`)) return fail("Upload the cover to this post before using it.");
    const bad = await verifyUpload("sites", i.coverPath);
    if (bad) return fail(bad);
  }

  const row: Record<string, unknown> = {
    title: i.title,
    slug: i.slug,
    seo_title: i.seoTitle,
    description: i.description,
    primary_keyword: i.primaryKeyword,
    audience: i.audience,
    body_md: i.bodyMd,
    cover_path: i.coverPath,
    cover_alt: i.coverPath ? i.coverAlt : null,
    author_name: i.authorName || DEFAULT_AUTHOR,
    updated_by: adminId,
  };
  if (i.meaningfulUpdate && isLivePost(before, now)) row.modified_at = now.toISOString();

  const { error } = await admin.from("blog_posts").update(row).eq("id", i.id);
  if (error) return fail(error.message.includes("blog_posts_slug_key") ? "slug: Another post already uses that address." : error.message);

  if (i.slug !== before.slug) {
    // The new address can't stay a redirect to anything; the old one redirects here if it was ever live.
    await admin.from("blog_slug_redirects").delete().eq("old_slug", i.slug);
    if (wasEverLive(before, now)) {
      const { error: rErr } = await admin.from("blog_slug_redirects").upsert({ old_slug: before.slug, post_id: i.id }, { onConflict: "old_slug" });
      if (rErr) console.error("[blog] redirect", rErr.message);
    }
  }

  // The old cover file goes once it's replaced or removed.
  if (before.cover_path && before.cover_path !== i.coverPath && before.cover_path.startsWith(`blog/${i.id}/`)) {
    await removeObjects("sites", [before.cover_path]);
  }

  await audit(admin, adminId, "blog_post_update", i.id, pick(before), pick(row));
  return ok({ id: i.id, slug: i.slug, oldSlug: before.slug });
}

/** What the audit log keeps (not the whole body). */
const pick = (r: Record<string, unknown> | BlogPost) => {
  const o = r as Record<string, unknown>;
  return {
    title: o.title,
    slug: o.slug,
    status: o.status,
    publish_at: o.publish_at,
    audience: o.audience,
    body_chars: typeof o.body_md === "string" ? o.body_md.length : undefined,
  };
};

const PublishInput = z.object({
  id: z.string().uuid(),
  /** When it goes live (ISO). Empty = now. */
  at: z.iso
    .datetime({ offset: true })
    .nullish()
    .transform((v) => v ?? null),
});

/** Publish now, or schedule for later (a future time). */
export async function publishPost(admin: Sb, adminId: string, input: unknown, now = new Date()) {
  const p = parseInput(PublishInput, input);
  if (!p.ok) return p;
  const before = await loadPostAdmin(admin, p.data.id);
  if (!before) return fail("That post doesn't exist anymore.");
  if (!before.title.trim()) return fail("Add a title before publishing.");
  if (!before.body_md.trim()) return fail("Write the post before publishing.");
  const at = p.data.at ? new Date(p.data.at) : now;
  if (p.data.at && at.getTime() > now.getTime() + 366 * 86_400_000) return fail("Schedule it within the next year.");
  const publishAt = (at < now ? now : at).toISOString();
  const row = {
    status: "published",
    publish_at: publishAt,
    // Keeps the date it first went live; a never-live post takes its new date.
    first_published_at: wasEverLive(before, now) ? before.first_published_at : publishAt,
    updated_by: adminId,
  };
  const { error } = await admin.from("blog_posts").update(row).eq("id", before.id);
  if (error) return fail(error.message);
  await audit(admin, adminId, at > now ? "blog_post_schedule" : "blog_post_publish", before.id, pick(before), row);
  return ok({ id: before.id, slug: before.slug, publishAt });
}

const IdInput = z.object({ id: z.string().uuid() });

/** Back to draft: the page stops showing (404) until it's published again. */
export async function unpublishPost(admin: Sb, adminId: string, input: unknown) {
  return setStatus(admin, adminId, input, "draft");
}

/** Out of the way, but kept. Archived posts don't show. */
export async function archivePost(admin: Sb, adminId: string, input: unknown) {
  return setStatus(admin, adminId, input, "archived");
}

async function setStatus(admin: Sb, adminId: string, input: unknown, status: "draft" | "archived") {
  const p = parseInput(IdInput, input);
  if (!p.ok) return p;
  const before = await loadPostAdmin(admin, p.data.id);
  if (!before) return fail("That post doesn't exist anymore.");
  const row = { status, publish_at: null, updated_by: adminId };
  const { error } = await admin.from("blog_posts").update(row).eq("id", before.id);
  if (error) return fail(error.message);
  await audit(admin, adminId, status === "draft" ? "blog_post_unpublish" : "blog_post_archive", before.id, pick(before), row);
  return ok({ id: before.id, slug: before.slug });
}

/** Delete a post and its images. A post that has ever been live: owner only. */
export async function deletePost(admin: Sb, adminId: string, level: "admin" | "owner", input: unknown, now = new Date()) {
  const p = parseInput(IdInput, input);
  if (!p.ok) return p;
  const before = await loadPostAdmin(admin, p.data.id);
  if (!before) return fail("That post doesn't exist anymore.");
  if (wasEverLive(before, now) && level !== "owner") return fail("This post has been live, so only a Knotly owner can delete it. You can archive it instead.");
  const { error } = await admin.from("blog_posts").delete().eq("id", before.id);
  if (error) return fail(error.message);
  await removeObjects("sites", ownImagePaths(before));
  await audit(admin, adminId, "blog_post_delete", before.id, pick(before), null);
  return ok({ id: before.id, slug: before.slug });
}

const UploadInput = z.object({
  postId: z.string().uuid(),
  contentType: z.string().max(60),
  bytes: z.number().int().positive(),
});

/** A signed upload for a cover or body image, in the post's own folder. */
export async function requestBlogUpload(admin: Sb, input: unknown) {
  const p = parseInput(UploadInput, input);
  if (!p.ok) return p;
  const problem = uploadProblem("sites", p.data.contentType, p.data.bytes);
  if (problem) return fail(problem);
  if (!(await loadPostAdmin(admin, p.data.postId))) return fail("That post doesn't exist anymore.");
  const path = `blog/${p.data.postId}/${randomUUID()}.${p.data.contentType === "image/jpeg" ? "jpg" : "webp"}`;
  return ok({ path, src: `/media/sites/${path}`, ticket: await uploadTicket("sites", path, p.data) });
}

const ConfirmInput = z.object({ postId: z.string().uuid(), path: z.string().max(200) });

/** After the browser uploads a body image: it must be in this post's folder, there, and fit the rules. */
export async function confirmBlogImage(_admin: Sb, input: unknown) {
  const p = parseInput(ConfirmInput, input);
  if (!p.ok) return p;
  const { postId, path } = p.data;
  if (!path.startsWith(`blog/${postId}/`) || !BLOG_IMAGE_SRC.test(`/media/sites/${path}`)) return fail("That image isn't one of this post's uploads.");
  const bad = await verifyUpload("sites", path);
  if (bad) return fail(bad);
  return ok({ src: `/media/sites/${path}` });
}
