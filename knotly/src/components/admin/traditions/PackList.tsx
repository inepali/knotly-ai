// src/components/admin/traditions/PackList.tsx — tradition packs table and the "New pack" popup.
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPackAction } from "@/app/admin/traditions/actions";
import { buttonClasses, fieldClasses, hintClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import type { PackListRow } from "@/lib/tradition-pack-admin";
import { PackStatusPill } from "./PackStatusPill";

const keyFrom = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // drop accents: "ā" → "a"
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/, "");

function NewPackDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  const reset = () => {
    setName("");
    setKey("");
    setKeyTouched(false);
    setDescription("");
    setError("");
  };

  return (
    <dialog
      ref={ref}
      onClose={() => {
        reset();
        onClose();
      }}
      aria-labelledby="new-pack-title"
      className="m-auto w-full max-w-lg rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          start(async () => {
            const r = await createPackAction({ key, name, description });
            if (!r.ok) return setError(r.error);
            router.push(`/admin/traditions/${r.key}`);
          });
        }}
      >
        <div className="space-y-4 px-6 pt-6 pb-2">
          <h2 id="new-pack-title" className="text-lg font-semibold text-gray-900">
            New tradition pack
          </h2>
          <div>
            <label htmlFor="np-name" className={labelClasses}>
              Name
            </label>
            <input
              id="np-name"
              className={fieldClasses}
              value={name}
              maxLength={60}
              required
              autoFocus
              placeholder="Hindu (North Indian)"
              onChange={(e) => {
                setName(e.target.value);
                if (!keyTouched) setKey(keyFrom(e.target.value));
              }}
            />
          </div>
          <div>
            <label htmlFor="np-key" className={labelClasses}>
              Key
            </label>
            <input
              id="np-key"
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
            <p className={hintClasses}>Lowercase letters, numbers and underscores, e.g. hindu. It can&apos;t change later.</p>
          </div>
          <div>
            <label htmlFor="np-desc" className={labelClasses}>
              Description
            </label>
            <textarea id="np-desc" rows={2} className={fieldClasses} value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} />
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

export default function PackList({ rows }: { rows: PackListRow[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  return (
    <div className="mt-6">
      <button type="button" className={buttonClasses("primary", "md")} onClick={() => setAdding(true)}>
        New pack
      </button>
      <div className={`${panelClasses} mt-6 overflow-x-auto`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-5 py-3 font-medium">Pack</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Reviewed by</th>
              <th className="px-5 py-3 text-right font-medium">Items</th>
              <th className="px-5 py-3 text-right font-medium">Templates</th>
              <th className="w-10 px-5 py-3">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rows.map((r) => (
              <tr key={r.key} onClick={() => router.push(`/admin/traditions/${r.key}`)} className="cursor-pointer hover:bg-gray-50">
                <td className="px-5 py-3">
                  <Link href={`/admin/traditions/${r.key}`} onClick={(e) => e.stopPropagation()} className="font-medium text-gray-900 hover:underline">
                    {r.name}
                  </Link>
                  <span className="block font-mono text-xs text-gray-500">{r.key}</span>
                </td>
                <td className="px-5 py-3">
                  <PackStatusPill status={r.status} live={r.live} />
                </td>
                <td className="px-5 py-3 text-gray-700">
                  {r.reviewer ? (
                    <>
                      {r.reviewer}
                      {r.reviewedAt && <span className="block text-xs text-gray-500">{new Date(r.reviewedAt).toLocaleDateString("en-US", { timeZone: "UTC" })}</span>}
                    </>
                  ) : (
                    <span className="text-gray-400">Not yet</span>
                  )}
                </td>
                <td className="px-5 py-3 text-right tabular-nums">{r.items}</td>
                <td className="px-5 py-3 text-right tabular-nums">{r.templates}</td>
                <td className="px-5 py-3 text-gray-400" aria-hidden="true">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-gray-500">
                  No packs yet. Start with one, e.g. Hindu (North Indian).
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <NewPackDialog open={adding} onClose={() => setAdding(false)} />
    </div>
  );
}
