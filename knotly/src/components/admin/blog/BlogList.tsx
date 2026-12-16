// src/components/admin/blog/BlogList.tsx — the Admin → Blog table and the "New post" popup.
// Click a row to open the editor.
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPostAction } from "@/app/admin/blog/actions";
import { buttonClasses, fieldClasses, hintClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { AUDIENCE_LABELS, BLOG_AUDIENCES, blogDateTime, postStatus, type BlogAudience } from "@/lib/blog";
import type { AdminPostRow } from "@/lib/blog-admin";

type Status = ReturnType<typeof postStatus>;

export const STATUS_PILL: Record<Status, { label: string; cls: string; dot: string }> = {
  draft: { label: "Draft", cls: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  scheduled: { label: "Scheduled", cls: "bg-cyan-50 text-cyan-800", dot: "bg-cyan-600" },
  live: { label: "Live", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  archived: { label: "Archived", cls: "bg-gray-100 text-gray-600", dot: "bg-gray-400" },
};

export function StatusPill({ status }: { status: Status }) {
  const st = STATUS_PILL[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${st.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} aria-hidden="true" />
      {st.label}
    </span>
  );
}

function NewPostDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [keyword, setKeyword] = useState("");
  const [audience, setAudience] = useState<BlogAudience>("vendor");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setTitle("");
      setKeyword("");
      setError("");
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open]);

  const submit = () => {
    setError("");
    start(async () => {
      const r = await createPostAction({ title, audience, primaryKeyword: keyword });
      if (!r.ok) return setError(r.error);
      router.push(`/admin/blog/${r.id}`);
    });
  };

  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="new-post-title" className="m-auto w-full max-w-lg rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="space-y-4 px-6 pt-6 pb-2">
          <h2 id="new-post-title" className="text-lg font-semibold text-gray-900">
            New post
          </h2>
          <div>
            <label htmlFor="np-title" className={labelClasses}>
              Title
            </label>
            <input id="np-title" className={fieldClasses} value={title} maxLength={120} required autoFocus onChange={(e) => setTitle(e.target.value)} />
            <p className={hintClasses}>The address is made from the title. You can change both later.</p>
          </div>
          <div>
            <label htmlFor="np-kw" className={labelClasses}>
              Main keyword
            </label>
            <input
              id="np-kw"
              className={fieldClasses}
              value={keyword}
              maxLength={80}
              placeholder="how to get wedding clients"
              onChange={(e) => setKeyword(e.target.value)}
            />
            <p className={hintClasses}>From the keyword sheet. The SEO tab checks where it appears.</p>
          </div>
          <fieldset>
            <legend className={labelClasses}>Written for</legend>
            <div className="flex flex-wrap gap-4">
              {BLOG_AUDIENCES.map((a) => (
                <label key={a} className="flex items-center gap-2 text-sm text-gray-800">
                  <input type="radio" name="np-aud" value={a} checked={audience === a} onChange={() => setAudience(a)} className="size-4 border-gray-400 text-cyan-700 focus:ring-cyan-700" />
                  {AUDIENCE_LABELS[a]}
                </label>
              ))}
            </div>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
          <button type="button" disabled={pending} className={buttonClasses("ghost", "md")} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" disabled={pending || !title.trim()} className={buttonClasses("primary", "md")}>
            {pending ? "Creating…" : "Create and open"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** nowIso: the server's clock when the page was made, so server and browser agree on each status. */
export default function BlogList({ rows, nowIso }: { rows: AdminPostRow[]; nowIso: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<"all" | Status>("all");
  const now = new Date(nowIso);
  const withStatus = rows.map((r) => ({ ...r, st: postStatus(r, now) }));
  const shown = withStatus.filter((r) => filter === "all" || r.st === filter);

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClasses("primary", "md")} onClick={() => setAdding(true)}>
          New post
        </button>
        <a href="/blog" target="_blank" rel="noopener" className={buttonClasses("outline", "md")}>
          View blog
        </a>
        <label className="ml-auto flex items-center gap-2 text-sm text-gray-700">
          Show
          <select className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="all">All</option>
            <option value="live">Live</option>
            <option value="scheduled">Scheduled</option>
            <option value="draft">Drafts</option>
            <option value="archived">Archived</option>
          </select>
        </label>
      </div>

      <div className={`${panelClasses} mt-6 overflow-x-auto`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-5 py-3 font-medium">Post</th>
              <th className="px-5 py-3 font-medium">For</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Publish date</th>
              <th className="px-5 py-3 font-medium">Updated</th>
              <th className="w-10 px-5 py-3">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((r) => (
              <tr key={r.id} onClick={() => router.push(`/admin/blog/${r.id}`)} className="cursor-pointer hover:bg-gray-50">
                <td className="px-5 py-3">
                  <Link href={`/admin/blog/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-gray-900 hover:underline">
                    {r.title}
                  </Link>
                  <span className="block text-xs text-gray-500">
                    <span className="font-mono">/blog/{r.slug}</span>
                    {r.primary_keyword && <> · {r.primary_keyword}</>}
                  </span>
                </td>
                <td className="px-5 py-3 text-gray-600">{AUDIENCE_LABELS[r.audience]}</td>
                <td className="px-5 py-3">
                  <StatusPill status={r.st} />
                </td>
                <td className="px-5 py-3 text-gray-600">{r.publish_at ? blogDateTime(r.publish_at) : "—"}</td>
                <td className="px-5 py-3 text-gray-600">{blogDateTime(r.updated_at)}</td>
                <td className="px-5 py-3 text-gray-400" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-gray-500">
                  {rows.length ? "No posts here." : "No posts yet. Start with the first row of the Blog calendar."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <NewPostDialog open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}
