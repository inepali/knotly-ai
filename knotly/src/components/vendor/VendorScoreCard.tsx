// src/components/vendor/VendorScoreCard.tsx — the vendor's own Knotly Score on the Business page:
// each part, its points, and how to raise it. Couples see the score once there are 3 client reviews.
import { panelClasses } from "@/components/ui/fields";
import { MIN_SCORE_REVIEWS, scoreBreakdown, showScore, type ScoreParts } from "@/lib/knotly-score";

export default function VendorScoreCard({ score, parts, reviewCount }: { score: number | null; parts: ScoreParts | null; reviewCount: number }) {
  if (score == null || !parts) return null;
  const visible = showScore(reviewCount);
  return (
    <section className={`${panelClasses} mt-6 p-6`} aria-labelledby="score-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="score-heading" className="text-base font-semibold">
          Your Knotly Score: {score}
        </h2>
        <span className="text-xs text-gray-500">out of 100</span>
      </div>
      <p className="mt-1 text-sm text-gray-600">
        {visible
          ? "Couples see it next to your name."
          : `Couples see it once you have ${MIN_SCORE_REVIEWS} client reviews (you have ${reviewCount}). Until then your page says "New on Knotly".`}
      </p>
      <ul className="mt-4 space-y-2 text-sm">
        {scoreBreakdown(parts).map((b) => (
          <li key={b.label}>
            <div className="flex justify-between">
              <span className="font-medium">{b.label}</span>
              <span className="text-gray-600">
                {b.points} / {b.max}
              </span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.round((100 * b.points) / b.max)}%` }} />
            </div>
            {b.points < b.max && <p className="mt-0.5 text-xs text-gray-500">{b.tip}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
