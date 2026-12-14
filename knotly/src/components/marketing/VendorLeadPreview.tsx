// src/components/marketing/VendorLeadPreview.tsx — a drawn-in-CSS preview of a vendor lead with an
// agent-drafted estimate, for the /for-vendors hero. Moved off the couple home page's slider so the
// home page stays couple-only. Names and amounts are made up; the lead fee comes from Admin → Pricing.
export function VendorLeadPreview({ leadFee }: { leadFee: string | null }) {
  return (
    <div className="relative">
      <div aria-hidden className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-cyan-100 via-white to-amber-50 blur-2xl" />
      <div className="overflow-hidden rounded-3xl bg-white shadow-xl shadow-cyan-900/10 ring-1 ring-gray-900/5">
        <div className="flex items-center gap-1.5 border-b border-gray-100 px-4 py-3">
          <span className="size-2.5 rounded-full bg-gray-200" />
          <span className="size-2.5 rounded-full bg-gray-200" />
          <span className="size-2.5 rounded-full bg-gray-200" />
          <span className="ml-3 rounded-full bg-cyan-50 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-800">Leads</span>
        </div>
        <div className="space-y-2.5 p-5 sm:p-6">
          <div className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2.5">
            <div>
              <p className="text-sm font-semibold text-gray-900">New lead · Oct 9, 2027</p>
              <p className="text-xs text-gray-600">140 guests · Charlotte · budget fits</p>
            </div>
            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">New</span>
          </div>
          <div className="rounded-xl p-3 ring-1 ring-gray-100">
            <p className="text-xs font-medium text-gray-500">Your agent drafted an estimate</p>
            <p className="mt-1 text-sm text-gray-900">
              Full-day package with second shooter: <strong>$3,400</strong>
            </p>
            <div className="mt-2 flex gap-2">
              <span className="rounded-lg bg-cyan-700 px-2.5 py-1 text-xs font-semibold text-white">Approve &amp; send</span>
              <span className="rounded-lg px-2.5 py-1 text-xs ring-1 ring-gray-200">Edit</span>
            </div>
          </div>
          <p className="text-center text-xs text-gray-500">
            Free to join · {leadFee ? `pay ${leadFee} only` : "pay a small fee only"} when a couple opens your estimate
          </p>
          <h3 className="pt-2 text-lg font-semibold text-gray-900">Leads that fit</h3>
          <p className="text-sm text-gray-600">Your AI agent drafts estimates; you approve. Pay only for real interest.</p>
        </div>
      </div>
    </div>
  );
}
