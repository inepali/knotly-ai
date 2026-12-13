// src/components/listing/FounderBadge.tsx — the Founder Member badge. No imports, so both server pages
// (listings, public vendor page) and client forms (vendor Business page) can use it.

/** Founder Member (founder-vendors-spec.md v2): granted by Knotly, permanent. Sits next to the Verified badge. */
export function FounderBadge({ founder, compact, why = "One of Knotly's first Founder Members." }: { founder?: boolean | null; compact?: boolean; why?: string }) {
  if (!founder) return null;
  if (compact)
    return (
      <span title={`Founder Member: ${why}`} className="ml-1 inline-flex align-middle text-amber-600">
        <FounderIcon className="size-4" />
        <span className="sr-only">Founder Member</span>
      </span>
    );
  return (
    <span title={why} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2.5 py-0.5 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
      <FounderIcon className="size-4" />
      Founder Member
    </span>
  );
}

function FounderIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" />
    </svg>
  );
}
