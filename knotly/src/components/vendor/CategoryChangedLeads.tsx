// src/components/vendor/CategoryChangedLeads.tsx — leads from the vendor's old category after a
// category change (vendor-category-lock-spec.md §5): read-only, with Pass to hide one (free).
"use client";
import { panelClasses, buttonClasses } from "@/components/ui/fields";
import { categoryLabel } from "@/lib/categories";
import { passCategoryChangedLeadAction } from "@/app/vendor/dashboard/actions";
import { useAction } from "@/components/dashboard/useAction";

export type CategoryChangedLead = { id: string; request: string; category: string | null; at: string };

export default function CategoryChangedLeads({ leads }: { leads: CategoryChangedLead[] }) {
  if (!leads.length) return null;
  return (
    <section className="mb-8 rounded-2xl bg-gray-50 p-5 ring-1 ring-gray-200">
      <h2 className="text-lg font-semibold text-gray-900">From your old category ({leads.length})</h2>
      <p className="mt-1 text-sm text-gray-600">
        You changed what you do, so you can&apos;t respond to these. They no longer hold one of the couple&apos;s spots.
      </p>
      <ul className="mt-3 space-y-3">
        {leads.map((l) => (
          <Lead key={l.id} lead={l} />
        ))}
      </ul>
    </section>
  );
}

function Lead({ lead }: { lead: CategoryChangedLead }) {
  const pass = useAction();
  const name = lead.category ? categoryLabel(lead.category) : "your old category";
  return (
    <li className={`${panelClasses} flex flex-wrap items-start justify-between gap-3 p-4 text-sm`}>
      <div className="max-w-2xl">
        <p className="text-xs font-medium text-gray-600">
          🔒 This lead is for a {name}. You changed your category, so you can&apos;t respond.
        </p>
        <p className="mt-1 text-gray-700">{lead.request}</p>
        {pass.error && (
          <p role="alert" className="mt-1 text-red-600">
            {pass.error}
          </p>
        )}
      </div>
      <button
        type="button"
        className={buttonClasses("outline", "sm")}
        disabled={pass.pending}
        onClick={() => pass.run(() => passCategoryChangedLeadAction({ threadId: lead.id }))}
      >
        Pass
      </button>
    </li>
  );
}
