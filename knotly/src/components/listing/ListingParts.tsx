// src/components/listing/ListingParts.tsx — pieces shared by the public listing pages.
import Link from "next/link";
import { categoryLabel } from "@/lib/categories";
import { metaDescription, vendorPath } from "@/lib/vendor-seo";
import { coupleCtaLink, ratingSummary, usd } from "@/lib/listing";
import { isPublicRelease } from "@/lib/release";
import { portfolioUrl } from "@/lib/portfolio";
import type { ListedVendor } from "@/lib/public-listing";
import { buttonClasses } from "@/components/ui/fields";

export function Breadcrumbs({ items }: { items: { name: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-gray-500">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((it, i) => (
          <li key={it.name} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true">/</span>}
            {it.href ? (
              <Link href={it.href} className="hover:text-gray-900 hover:underline">
                {it.name}
              </Link>
            ) : (
              <span aria-current="page">{it.name}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/**
 * "Get free estimates" (couples open) or "Get notified when we open" (Phase 1), with the city and
 * vendor type carried along. Server-rendered only: it reads the release switch.
 */
export function EstimatesButton({ metro, category, vendorId, label }: { metro?: string; category?: string; vendorId?: string; label?: string }) {
  const cta = coupleCtaLink({ open: isPublicRelease(), metro, category, vendorId });
  return (
    <Link href={cta.href} className={buttonClasses("primary", "lg")}>
      {label ?? cta.label} →
    </Link>
  );
}

/** "★ 4.8 (12 reviews)" from client-written reviews. Nothing when no client has rated them yet. */
export function RatingBadge({ avg, count, className }: { avg?: number | string | null; count?: number | null; className?: string }) {
  const r = ratingSummary(avg, count);
  if (!r) return null;
  return (
    <p className={`flex items-center gap-1 text-sm ${className ?? ""}`}>
      <span className="sr-only">{r.label}</span>
      <span aria-hidden="true" className="flex items-center gap-1">
        <Stars value={r.value} />
        <span className="font-semibold text-gray-900">{r.value.toFixed(1)}</span>
        <span className="text-gray-500">({r.count})</span>
      </span>
    </p>
  );
}

/** Founder Vendor: one of Knotly's first vendors (founder-vendors-spec.md). Sits next to the Verified badge. */
export function FounderBadge({ founder, compact }: { founder?: boolean | null; compact?: boolean }) {
  if (!founder) return null;
  const why = "One of the first vendors to join Knotly.";
  if (compact)
    return (
      <span title={`Founder Vendor: ${why}`} className="ml-1 inline-flex align-middle">
        <FounderIcon className="size-4" />
        <span className="sr-only">Founder Vendor</span>
      </span>
    );
  return (
    <span title={why} className="inline-flex items-center gap-1 rounded-full bg-[#4CB0CA]/10 px-2.5 py-0.5 text-sm font-medium text-[#2B6F84] ring-1 ring-[#4CB0CA]/40">
      <FounderIcon className="size-4" />
      Founder Vendor
    </span>
  );
}

/**
 * Shield with a star in the Knotly logo teal (#4CB0CA → #377F97). Same artwork as
 * public/founder-badge.svg. The gradient id is fixed: every copy is identical, so sharing it is safe.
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

/** ✔ Verified business / Verified owner. `compact` is the small check next to a name on cards. */
export function VerifiedBadge({ kind, compact }: { kind?: "business" | "sole_prop" | null; compact?: boolean }) {
  if (!kind) return null;
  const label = kind === "sole_prop" ? "Verified owner" : "Verified business";
  const why = "Knotly spoke with the owner, checked their business identity, and confirmed a review from a past client.";
  if (compact)
    return (
      <span title={`${label}: ${why}`} className="ml-1 inline-flex align-middle text-emerald-600">
        <CheckIcon className="size-4" />
        <span className="sr-only">{label}</span>
      </span>
    );
  return (
    <span title={why} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
      <CheckIcon className="size-4" />
      {label}
    </span>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className={className}>
      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.7-9.3a1 1 0 00-1.4-1.4L9 10.6 7.7 9.3a1 1 0 00-1.4 1.4l2 2a1 1 0 001.4 0l4-4z" clipRule="evenodd" />
    </svg>
  );
}

/** Five stars filled to the rating (to the nearest half). */
function Stars({ value }: { value: number }) {
  const half = Math.round(value * 2) / 2;
  return (
    <span className="flex">
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = half >= n ? 100 : half >= n - 0.5 ? 50 : 0;
        return (
          <span key={n} className="relative inline-block size-4">
            <StarIcon className="absolute inset-0 size-4 text-gray-200" />
            <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill}%` }}>
              <StarIcon className="size-4 text-amber-400" />
            </span>
          </span>
        );
      })}
    </span>
  );
}

function StarIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className}>
      <path d="M10 1.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.5 7.7l5.9-.9L10 1.5z" />
    </svg>
  );
}

export function VendorCard({ v, cityName, homeCityName }: { v: ListedVendor; cityName: string; homeCityName?: string }) {
  const href = vendorPath({ slug: v.slug, metro_slug: v.home_metro, category: v.category });
  if (!href) return null;
  return (
    <li>
      <Link
        href={href}
        className="flex h-full gap-4 rounded-2xl border border-gray-200 p-4 transition hover:border-cyan-300 hover:shadow-sm"
      >
        {v.cover_thumb_path ? (
          // eslint-disable-next-line @next/next/no-img-element -- public CDN thumbnail, already 600px
          <img
            src={portfolioUrl(v.cover_thumb_path)}
            alt={`${v.business_name}, ${categoryLabel(v.category).toLowerCase()}`}
            loading="lazy"
            decoding="async"
            className="h-20 w-20 flex-none rounded-xl bg-gray-100 object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-20 w-20 flex-none items-center justify-center rounded-xl bg-cyan-50 text-xl font-semibold text-cyan-700"
          >
            {v.business_name.trim().charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0">
          <h3 className="font-semibold text-gray-900">
            {v.business_name}
            <VerifiedBadge kind={v.verification_kind} compact />
            <FounderBadge founder={v.founder} compact />
          </h3>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2">
            <RatingBadge avg={v.rating_avg} count={v.rating_count} />
            {v.knotly_score != null && (
              <span title="Knotly Score, out of 100" className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-900 ring-1 ring-violet-200">
                Knotly Score {v.knotly_score}
              </span>
            )}
          </div>
          <p className="text-sm text-gray-600">
            {v.min_price ? `From ${usd(v.min_price)}` : categoryLabel(v.category)}
            {" · "}
            {homeCityName && v.home_metro !== v.listing_metro ? `Based in ${homeCityName}, serves ${cityName}` : cityName}
          </p>
          {v.bio && <p className="mt-1 line-clamp-2 text-sm text-gray-700">{metaDescription(v.bio, "", 140)}</p>}
        </div>
      </Link>
    </li>
  );
}

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <dl className="mt-4 space-y-5">
      {items.map((f) => (
        <div key={f.q}>
          <dt className="font-medium text-gray-900">{f.q}</dt>
          <dd className="mt-1 text-gray-700">{f.a}</dd>
        </div>
      ))}
    </dl>
  );
}
