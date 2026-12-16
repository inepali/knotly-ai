"use server";
// Admin → Blog server actions (admin-blog-spec.md). Each re-checks the admin, then uses the service
// role. Any admin can write, schedule and publish; deleting a post that has been live is owner-only
// (checked in deletePost).
import { revalidatePath } from "next/cache";
import { adminOrError } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  archivePost,
  confirmBlogImage,
  createPost,
  deletePost,
  publishPost,
  requestBlogUpload,
  savePost,
  unpublishPost,
} from "@/lib/blog-admin";
import { postPath, type SavePostInput } from "@/lib/blog";

type Fail = { ok: false; error: string };

/** The admin pages, /blog, the post's page(s) and the sitemap. */
function revalidateBlog(...slugs: (string | null | undefined)[]) {
  revalidatePath("/admin/blog");
  revalidatePath("/blog");
  for (const s of new Set(slugs.filter(Boolean))) revalidatePath(postPath(s!));
  revalidatePath("/sitemap.xml");
}

export async function createPostAction(input: { title: string; audience: "vendor" | "couple" | "both"; primaryKeyword?: string | null }): Promise<{ ok: true; id: string } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await createPost(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidatePath("/admin/blog");
  return { ok: true, id: r.data.id };
}

export async function savePostAction(input: SavePostInput): Promise<{ ok: true; slug: string } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await savePost(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  revalidateBlog(r.data.slug, r.data.oldSlug);
  revalidatePath(`/admin/blog/${r.data.id}`);
  return { ok: true, slug: r.data.slug };
}

/** at: ISO time to go live, or null for now. */
export async function publishPostAction(id: string, at: string | null): Promise<{ ok: true; publishAt: string } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await publishPost(supabaseAdmin, me.userId, { id, at });
  if (!r.ok) return { ok: false, error: r.error };
  revalidateBlog(r.data.slug);
  revalidatePath(`/admin/blog/${id}`);
  return { ok: true, publishAt: r.data.publishAt };
}

export async function unpublishPostAction(id: string): Promise<{ ok: true } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await unpublishPost(supabaseAdmin, me.userId, { id });
  if (!r.ok) return { ok: false, error: r.error };
  revalidateBlog(r.data.slug);
  revalidatePath(`/admin/blog/${id}`);
  return { ok: true };
}

export async function archivePostAction(id: string): Promise<{ ok: true } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await archivePost(supabaseAdmin, me.userId, { id });
  if (!r.ok) return { ok: false, error: r.error };
  revalidateBlog(r.data.slug);
  revalidatePath(`/admin/blog/${id}`);
  return { ok: true };
}

export async function deletePostAction(id: string): Promise<{ ok: true } | Fail> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await deletePost(supabaseAdmin, me.userId, me.level, { id });
  if (!r.ok) return { ok: false, error: r.error };
  revalidateBlog(r.data.slug);
  return { ok: true };
}

export async function requestBlogUploadAction(input: { postId: string; contentType: string; bytes: number }) {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  return requestBlogUpload(supabaseAdmin, input);
}

export async function confirmBlogImageAction(input: { postId: string; path: string }) {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false as const, error: me.error };
  return confirmBlogImage(supabaseAdmin, input);
}
