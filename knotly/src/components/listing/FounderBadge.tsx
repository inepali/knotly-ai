// src/components/listing/FounderBadge.tsx — the Founder Member badge. No imports, so both server pages
// (listings, public vendor page) and client forms (vendor Business page) can use it.

/** Founder Member (founder-vendors-spec.md v2): granted by Knotly, permanent. Sits next to the Verified badge. */
export function FounderBadge({ founder, compact, why = "One of Knotly's first Founder Members." }: { founder?: boolean | null; compact?: boolean; why?: string }) {
  if (!founder) return null;
  if (compact)
    return (
      <span title={`Founder Member: ${why}`} className="ml-1 inline-flex align-middle">
        <FounderIcon className="size-4" />
        <span className="sr-only">Founder Member</span>
      </span>
    );
  return (
    <span title={why} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#4CB0CA]/10 px-2.5 py-0.5 text-sm font-medium text-[#2B6F84] ring-1 ring-[#4CB0CA]/40">
      <FounderIcon className="size-4" />
      Founder Member
    </span>
  );
}

/**
 * Shield + star in the Knotly logo teal (#4CB0CA → #377F97); same artwork as public/founder-badge.svg.
 * The gradient id is fixed: every copy is identical, so sharing one id on a page is safe.
 */
export function FounderIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <defs>
        <linearGradient id="knotly-founder-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4CB0CA" />
          <stop offset="1" stopColor="#377F97" />
        </linearGradient>
      </defs>
      <path fill="url(#knotly-founder-grad)" d="M12 1.5 20.5 4.5V11c0 5.5-3.7 9.6-8.5 11.5C7.2 20.6 3.5 16.5 3.5 11V4.5Z" />
      <path fill="none" stroke="#fff" strokeOpacity={0.6} strokeWidth={0.75} d="M12 3.4 18.7 5.8V11c0 4.4-2.8 7.7-6.7 9.4C8.1 18.7 5.3 15.4 5.3 11V5.8Z" />
      <path fill="#fff" d="M12 6.5 13.23 9.8 16.76 9.95 14 12.15 14.94 15.55 12 13.6 9.06 15.55 10 12.15 7.24 9.95 10.77 9.8Z" />
    </svg>
  );
}
