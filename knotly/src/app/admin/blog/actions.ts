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
import { BlogAiInput, blogAiBudgetMicros, cleanDraft, microsToUsd, usagePeriod } from "@/lib/blog-ai";
import { parseInput } from "@/lib/actions/result";
import { recordAiUsage } from "@/lib/ai-usage";
import { BlogWriterEmpty, writeBlogDraft } from "@/agent/blog-writer";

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

// ---- Write with AI (Haiku 5.5) ----------------------------------------------------------------

export type AiDraftResult =
  | { ok: true; seoTitle: string; description: string; body: string; costMicros: number | null; spentMicros: number; budgetMicros: number }
  | Fail;

/**
 * A first draft from the title and main keyword. Nothing is saved: the editor fills its fields and
 * the admin reviews, edits and saves. Stops when this month's blog AI spend reaches the budget
 * (BLOG_AI_MONTHLY_BUDGET_USD, default $2).
 */
export async function writePostWithAiAction(input: { postId: string; title: string; keyword: string; audience: string; notes?: string }): Promise<AiDraftResult> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const p = parseInput(BlogAiInput, input);
  if (!p.ok) return { ok: false, error: p.error.replace(/^\w+: /, "") };

  const budget = blogAiBudgetMicros();
  if (budget === 0) return { ok: false, error: "Write with AI is switched off (BLOG_AI_MONTHLY_BUDGET_USD is 0)." };
  const spent = await blogAiSpent();
  if (spent >= budget) return { ok: false, error: `This month's AI writing budget (${microsToUsd(budget)}) is used up. It resets on the 1st.` };

  let costMicros: number | null = null;
  const onCall = async (call: Parameters<typeof recordAiUsage>[1]) => {
    await recordAiUsage({ feature: "blog_writer", userId: me.userId, sourceId: p.data.postId }, call);
    costMicros = await lastCallCost(p.data.postId);
  };
  try {
    const draft = cleanDraft(await writeBlogDraft(p.data, { onCall }), p.data);
    if (!draft) return { ok: false, error: "The AI didn't return a usable draft. Try again, or add a few notes about what to cover." };
    return { ok: true, ...draft, costMicros, spentMicros: spent + (costMicros ?? 0), budgetMicros: budget };
  } catch (e) {
    // The real reason goes to the logs (with the cause, e.g. a provider or gateway error).
    const cause = e instanceof Error && e.cause ? ` (cause: ${e.cause instanceof Error ? e.cause.message : String(e.cause)})` : "";
    console.error("[blog-ai]", e instanceof Error ? `${e.name}: ${e.message}` : e, cause);
    if (e instanceof BlogWriterEmpty) return { ok: false, error: "The AI came back without a post. Please try again; adding a few notes about what to cover helps." };
    return { ok: false, error: "The AI writer isn't available right now. Please try again in a minute." };
  }
}

/** This month's blog-writer spend in micro-dollars (0 if it can't be read). */
async function blogAiSpent() {
  const { data, error } = await supabaseAdmin.from("ai_usage").select("cost_micros").eq("feature", "blog_writer").eq("period", usagePeriod());
  if (error) return 0;
  return ((data ?? []) as { cost_micros: number | null }[]).reduce((n, r) => n + Number(r.cost_micros ?? 0), 0);
}

/** What the call just logged for this post cost (the newest blog_writer row for it). */
async function lastCallCost(postId: string) {
  const { data } = await supabaseAdmin
    .from("ai_usage")
    .select("cost_micros")
    .eq("feature", "blog_writer")
    .eq("source_id", postId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as { cost_micros: number | null } | null)?.cost_micros ?? null;
}
