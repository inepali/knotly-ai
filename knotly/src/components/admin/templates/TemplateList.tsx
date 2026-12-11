// src/components/admin/templates/TemplateList.tsx — the templates table and the "New template"
// popup (blank, or a copy of an existing template). Click a row to open the designer.
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createTemplateAction } from "@/app/admin/templates/actions";
import { buttonClasses, fieldClasses, hintClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import type { TemplateListRow } from "@/lib/site-template-admin";
import { mediaUrl } from "@/lib/storage/areas";

const STATUS: Record<TemplateListRow["status"], { label: string; cls: string; dot: string }> = {
  draft: { label: "Draft", cls: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
  published: { label: "Published", cls: "bg-emerald-50 text-emerald-700", dot: "bg-emerald-500" },
  archived: { label: "Archived", cls: "bg-gray-100 text-gray-600", dot: "bg-gray-400" },
};

/** "Red Thread" → "red_thread" (same rule as the server). */
const keyFrom = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // drop accents: "ā" → "a"
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/, "");

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Never";

function NewTemplateDialog({ open, rows, onClose }: { open: boolean; rows: TemplateListRow[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [from, setFrom] = useState("blank");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      setName("");
      setKey("");
      setKeyTouched(false);
      setFrom("blank");
      setError("");
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open]);

  const submit = () => {
    setError("");
    start(async () => {
      const r = await createTemplateAction({ name, key, from });
      if (!r.ok) return setError(r.error);
      router.push(`/admin/templates/${r.id}`);
    });
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="new-template-title"
      className="m-auto w-full max-w-lg rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="space-y-4 px-6 pt-6 pb-2">
          <h2 id="new-template-title" className="text-lg font-semibold text-gray-900">
            New template
          </h2>
          <div>
            <label htmlFor="nt-name" className={labelClasses}>
              Name
            </label>
            <input
              id="nt-name"
              className={fieldClasses}
              value={name}
              maxLength={40}
              required
              autoFocus
              onChange={(e) => {
                setName(e.target.value);
                if (!keyTouched) setKey(keyFrom(e.target.value));
              }}
            />
          </div>
          <div>
            <label htmlFor="nt-key" className={labelClasses}>
              Key
            </label>
            <input
              id="nt-key"
              className={`${fieldClasses} font-mono`}
              value={key}
              maxLength={40}
              required
              pattern="[a-z0-9][a-z0-9_]{1,38}[a-z0-9]"
              onChange={(e) => {
                setKey(e.target.value);
                setKeyTouched(true);
              }}
            />
            <p className={hintClasses}>Lowercase letters, numbers and underscores. It can&apos;t change after the first publish.</p>
          </div>
          <div>
            <label htmlFor="nt-from" className={labelClasses}>
              Start from
            </label>
            <select id="nt-from" className={fieldClasses} value={from} onChange={(e) => setFrom(e.target.value)}>
              <option value="blank">A blank template</option>
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  A copy of {r.name}
                </option>
              ))}
            </select>
            <p className={hintClasses}>Copying is the quickest way to start: you get its colors, fonts, layout and starter sections.</p>
          </div>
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
          <button type="submit" disabled={pending} className={buttonClasses("primary", "md")}>
            {pending ? "Creating…" : "Create and open"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function TemplateList({ rows }: { rows: TemplateListRow[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<"all" | TemplateListRow["status"]>("all");
  const shown = rows.filter((r) => filter === "all" || r.status === filter);

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClasses("primary", "md")} onClick={() => setAdding(true)}>
          New template
        </button>
        <label className="ml-auto flex items-center gap-2 text-sm text-gray-700">
          Show
          <select className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="all">All</option>
            <option value="published">Published</option>
            <option value="draft">Drafts</option>
            <option value="archived">Archived</option>
          </select>
        </label>
      </div>

      <div className={`${panelClasses} mt-6 overflow-x-auto`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-5 py-3 font-medium">Template</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 text-right font-medium">Used by</th>
              <th className="px-5 py-3 font-medium">Last published</th>
              <th className="px-5 py-3 text-right font-medium">Order</th>
              <th className="w-10 px-5 py-3">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shown.map((r) => {
              const st = STATUS[r.status];
              return (
                <tr key={r.id} onClick={() => router.push(`/admin/templates/${r.id}`)} className="cursor-pointer hover:bg-gray-50">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      {r.previewPath ? (
                        // eslint-disable-next-line @next/next/no-img-element -- small admin thumbnail
                        <img src={mediaUrl("sites", r.previewPath)} alt="" className="h-10 w-16 rounded object-cover ring-1 ring-gray-200" />
                      ) : (
                        <span className="flex h-10 w-16 items-center justify-center gap-0.5 rounded bg-gray-50 ring-1 ring-gray-200" aria-hidden="true">
                          {r.swatches.slice(0, 4).map((c, i) => (
                            <span key={i} className="h-3 w-3 rounded-full" style={{ background: c }} />
                          ))}
                        </span>
                      )}
                      <span>
                        <Link
                          href={`/admin/templates/${r.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-medium text-gray-900 hover:underline"
                        >
                          {r.name}
                        </Link>
                        <span className="block text-xs text-gray-500">
                          <span className="font-mono">{r.key}</span>
                          {r.tags.length > 0 && <> · {r.tags.join(", ")}</>}
                        </span>
                      </span>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${st.cls}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} aria-hidden="true" />
                      {st.label}
                    </span>
                    {r.status === "published" && r.unpublished && <span className="ml-2 text-xs text-amber-700">Unpublished changes</span>}
                  </td>
                  <td className="px-5 py-3 text-right tabular-nums">{r.usedBy}</td>
                  <td className="px-5 py-3 text-gray-600">{day(r.publishedAt)}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-gray-600">{r.sort}</td>
                  <td className="px-5 py-3 text-gray-400" aria-hidden="true">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                      <path d="m9 6 6 6-6 6" />
                    </svg>
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-gray-500">
                  No templates here.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <NewTemplateDialog open={adding} rows={rows} onClose={() => setAdding(false)} />
    </div>
  );
}
