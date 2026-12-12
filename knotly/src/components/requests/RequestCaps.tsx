// src/components/requests/RequestCaps.tsx — "How many per category" on Our Wedding
// (client-direct-request-spec.md D2): one number per vendor type that limits estimates and direct
// requests together. It can't go below what's already in use; raising it asks the next vendors.
"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonClasses, fieldSmClasses, hintClasses, panelClasses } from "@/components/ui/fields";
import { categoryLabel } from "@/lib/categories";
import { setRequestCapAction } from "@/app/client/dashboard/actions";

export type CapRow = { category: string; cap: number; used: number };

export default function RequestCaps({ rows }: { rows: CapRow[] }) {
  if (!rows.length) return null;
  return (
    <section aria-labelledby="caps-h" className={`${panelClasses} mt-10 p-5`}>
      <h2 id="caps-h" className="text-lg font-semibold">
        How many vendors per category
      </h2>
      <p className={hintClasses}>Estimates and direct requests count together. You can raise this anytime.</p>
      <ul className="mt-3 divide-y divide-gray-100">
        {rows.map((r) => (
          <CapLine key={r.category} row={r} />
        ))}
      </ul>
    </section>
  );
}

function CapLine({ row }: { row: CapRow }) {
  const router = useRouter();
  const [value, setValue] = useState(String(row.cap));
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const n = Number(value);
  const changed = Number.isInteger(n) && n !== row.cap;
  return (
    <li className="flex flex-wrap items-center gap-3 py-2 text-sm">
      <span className="min-w-40 font-medium">{categoryLabel(row.category)}</span>
      <span className="text-gray-600">{row.used} in use</span>
      <input
        aria-label={`Limit for ${categoryLabel(row.category)}`}
        type="number"
        min={Math.max(1, row.used)}
        max={50}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className={`${fieldSmClasses} w-20`}
      />
      <button
        type="button"
        disabled={pending || !changed}
        onClick={() =>
          start(async () => {
            setError(null);
            const r = await setRequestCapAction(row.category, n);
            if (!r.ok) setError(r.error);
            else router.refresh();
          })
        }
        className={buttonClasses("outline", "sm")}
      >
        Save
      </button>
      {error && (
        <span role="alert" className="text-red-700">
          {error}
        </span>
      )}
    </li>
  );
}
