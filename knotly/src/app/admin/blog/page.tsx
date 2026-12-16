// Admin → Blog (admin-blog-spec.md): every post, its status and date. Click a row to edit it.
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { listPostsAdmin } from "@/lib/blog-admin";
import BlogList from "@/components/admin/blog/BlogList";

export const metadata = { title: "Blog · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function BlogAdminPage() {
  await requireAdmin();
  const rows = await listPostsAdmin(supabaseAdmin);
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Blog</h1>
      <p className="mt-1 max-w-2xl text-sm text-gray-600">
        Posts at knotly.net/blog. Write in Markdown, check the SEO tab, then publish now or schedule a time (New York time). Pick each
        week&apos;s topic and keyword from the Blog calendar.
      </p>
      <BlogList rows={rows} nowIso={new Date().toISOString()} />
    </div>
  );
}
