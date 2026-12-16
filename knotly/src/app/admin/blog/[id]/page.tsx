// Admin → Blog → one post: the editor (admin-blog-spec.md §4). Writing on the left; Preview and
// SEO tabs on the right; save, publish, schedule, unpublish, archive and delete at the bottom.
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadPostAdmin } from "@/lib/blog-admin";
import { siteUrl } from "@/lib/site";
import BlogEditor from "@/components/admin/blog/BlogEditor";

export const metadata = { title: "Edit post · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function BlogEditPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin();
  const { id } = await params;
  const post = await loadPostAdmin(supabaseAdmin, id);
  if (!post) notFound();
  return (
    <BlogEditor
      // A publish, schedule, unpublish or archive reloads the page: start the editor fresh then.
      key={`${post.status}-${post.publish_at}`}
      post={post}
      isOwner={me.isOwner}
      nowIso={new Date().toISOString()}
      site={siteUrl().replace(/^https?:\/\//, "")}
    />
  );
}
