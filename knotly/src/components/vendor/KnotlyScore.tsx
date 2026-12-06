// src/components/vendor/KnotlyScore.tsx — the Knotly Score next to a vendor's name, and the
// accounts Knotly confirmed. Spec: vendor-social-links-knotly-score-spec.md.
import { platformLabel } from "@/lib/social-links";
import { scoreReasons, showScore, type ScoreParts } from "@/lib/knotly-score";

/** "Knotly Score 87" with a tap-to-open breakdown; "New on Knotly" until 3 client reviews. */
export function KnotlyScore({ score, parts, reviewCount }: { score: number | null; parts: ScoreParts | null; reviewCount: number }) {
  if (score == null || !parts || !showScore(reviewCount))
    return (
      <span
        title="Knotly shows a score once a vendor has 3 reviews from clients."
        className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-sm font-medium text-gray-700"
      >
        New on Knotly
      </span>
    );
  return (
    <details className="group inline-block align-top">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full bg-violet-50 px-2.5 py-0.5 text-sm font-medium text-violet-900 ring-1 ring-violet-200 [&::-webkit-details-marker]:hidden">
        Knotly Score <strong className="text-base">{score}</strong>
        <span aria-hidden="true" className="text-xs text-violet-700 group-open:rotate-180">▾</span>
      </summary>
      <div className="mt-2 max-w-sm rounded-xl bg-white p-3 text-sm text-gray-700 shadow-lg ring-1 ring-gray-900/5">
        <p className="font-medium text-gray-900">Based on:</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          {scoreReasons(parts).map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-gray-500">
          Out of 100. It uses only what Knotly can check: client reviews, verification, replies to couples and profile.
          Follower counts don&apos;t count.
        </p>
      </div>
    </details>
  );
}

/** "Connected ✓ Google · Instagram": accounts Knotly confirmed are the vendor's. No links. */
export function ConnectedAccounts({ platforms }: { platforms: string[] }) {
  if (!platforms.length) return null;
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-sm text-gray-600" title="Knotly confirmed these accounts belong to this business.">
      <span className="font-medium text-emerald-700">Connected ✓</span>
      {platforms.map((p) => (
        <span key={p} className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">
          {platformLabel(p)}
        </span>
      ))}
    </p>
  );
}
