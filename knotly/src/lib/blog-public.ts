// src/lib/blog-public.ts — what /blog, /blog/[slug] and the sitemap read (admin-blog-spec.md §5).
// Only live posts (published, publish_at <= now) ever leave here. Reads use the service role, like
// the other public pages; nothing here throws: a missing table just means no posts.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { BLOG_PAGE_SIZE, POST_COLS, SLUG_RE, isLivePost, type BlogAudience, type BlogPost } from "./blog";

export type PostCard = Pick<
  BlogPost,
  "id" | "slug" | "title" | "description" | "body_md" | "audience" | "cover_path" | "cover_alt" | "publish_at" | "author_name"
>;
const CARD_COLS = "id, slug, title, description, body_md, audience, cover_path, cover_alt, publish_at, author_name";

/** Audiences a filter shows: "vendor" shows vendor and both. */
const audiencesFor = (a: BlogAudience | null) => (a === "vendor" ? ["vendor", "both"] : a === "couple" ? ["couple", "both"] : null);

/** One page of live posts, newest first. */
export async function loadLivePosts(o: { page?: number; audience?: BlogAudience | null; now?: Date } = {}) {
  const page = Math.max(1, Math.floor(o.page ?? 1));
  const now = (o.now ?? new Date()).toISOString();
  try {
    let q = supabaseAdmin.from("blog_posts").select(CARD_COLS, { count: "exact" }).eq("status", "published").lte("publish_at", now);
    const only = audiencesFor(o.audience ?? null);
    if (only) q = q.in("audience", only);
    const { data, error, count } = await q.order("publish_at", { ascending: false }).range((page - 1) * BLOG_PAGE_SIZE, page * BLOG_PAGE_SIZE - 1);
    if (error) return { posts: [] as PostCard[], total: 0, page };
    return { posts: (data ?? []) as PostCard[], total: count ?? 0, page };
  } catch {
    return { posts: [] as PostCard[], total: 0, page };
  }
}

/**
 * The post at /blog/{slug}: { post } when it's live, { redirect } when the slug is an old address of
 * a live post, or null (404).
 */
export async function loadLivePost(slug: string, now = new Date()): Promise<{ post: BlogPost } | { redirect: string } | null> {
  if (!SLUG_RE.test(slug) || slug.length > 80) return null;
  try {
    const { data } = await supabaseAdmin.from("blog_posts").select(POST_COLS).eq("slug", slug).maybeSingle();
    const post = data as BlogPost | null;
    if (post) return isLivePost(post, now) ? { post } : null;
    const { data: r } = await supabaseAdmin.from("blog_slug_redirects").select("post_id").eq("old_slug", slug).maybeSingle();
    if (!r) return null;
    const { data: target } = await supabaseAdmin
      .from("blog_posts")
      .select("slug, status, publish_at")
      .eq("id", (r as { post_id: string }).post_id)
      .maybeSingle();
    const t = target as Pick<BlogPost, "slug" | "status" | "publish_at"> | null;
    return t && isLivePost(t, now) && t.slug !== slug ? { redirect: t.slug } : null;
  } catch {
    return null;
  }
}

/** Up to n other live posts for the same readers, newest first. */
export async function relatedPosts(post: Pick<BlogPost, "id" | "audience">, n = 3, now = new Date()): Promise<PostCard[]> {
  try {
    let q = supabaseAdmin.from("blog_posts").select(CARD_COLS).eq("status", "published").lte("publish_at", now.toISOString()).neq("id", post.id);
    const only = audiencesFor(post.audience === "both" ? null : post.audience);
    if (only) q = q.in("audience", only);
    const { data, error } = await q.order("publish_at", { ascending: false }).limit(n);
    return error ? [] : ((data ?? []) as PostCard[]);
  } catch {
    return [];
  }
}

/** Every live post for the sitemap. */
export async function livePostsForSitemap(now = new Date()) {
  try {
    const { data, error } = await supabaseAdmin
      .from("blog_posts")
      .select("slug, publish_at, modified_at, cover_path")
      .eq("status", "published")
      .lte("publish_at", now.toISOString())
      .order("publish_at", { ascending: false });
    if (error) return [];
    return (data ?? []) as Pick<BlogPost, "slug" | "publish_at" | "modified_at" | "cover_path">[];
  } catch {
    return [];
  }
}
