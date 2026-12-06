// src/components/vendor/GoogleRating.tsx — "★ 4.9 · 132 Google reviews" on a vendor's public page.
// Loaded in the browser from /api/vendors/[id]/google-rating (never stored or cached, per Google's
// terms) and attributed to Google. Shows nothing until it loads, or when there's no rating.
"use client";
import { useEffect, useState } from "react";

export default function GoogleRating({ vendorId }: { vendorId: string }) {
  const [r, setR] = useState<{ rating: number; count: number } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/vendors/${vendorId}/google-rating`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((j: { rating: number | null; count?: number } | null) => {
        if (live && j?.rating && j.count) setR({ rating: j.rating, count: j.count });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [vendorId]);
  if (!r) return null;
  return (
    <p className="inline-flex items-center gap-1.5 text-sm text-gray-700">
      <span aria-hidden="true" className="text-amber-400">★</span>
      <span className="font-semibold text-gray-900">{r.rating.toFixed(1)}</span>
      <span>
        · {r.count.toLocaleString("en-US")} review{r.count === 1 ? "" : "s"} on{" "}
        {/* Google attribution (text form; swap in the official Google Maps logo asset when added). */}
        <span className="font-medium text-gray-600">Google Maps</span>
      </span>
    </p>
  );
}
