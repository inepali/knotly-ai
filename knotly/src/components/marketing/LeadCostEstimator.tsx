// src/components/marketing/LeadCostEstimator.tsx — "How many couples open your estimates a month?"
// on /for-vendors. Pure arithmetic on the live lead fee and reload step from pricing_config.
"use client";
import { useState } from "react";
import clsx from "clsx";

const CHOICES = [5, 10, 20, 40];
const usd = (cents: number) => (cents % 100 ? `$${(cents / 100).toFixed(2)}` : `$${cents / 100}`);

export function LeadCostEstimator({ feeCents, reloadStepCents }: { feeCents: number; reloadStepCents: number }) {
  const [opens, setOpens] = useState(10);
  const total = opens * feeCents;
  const reloads = reloadStepCents > 0 ? Math.ceil(total / reloadStepCents) : 0;
  const perReload = feeCents > 0 && reloadStepCents > 0 ? Math.floor(reloadStepCents / feeCents) : 0;

  return (
    <div className="rounded-2xl bg-gray-50 p-4 ring-1 ring-gray-200/70">
      <p id="opens-label" className="text-[0.9375rem] font-semibold text-gray-900">
        How many couples open your estimates a month?
      </p>
      <div role="group" aria-labelledby="opens-label" className="mt-3 grid grid-cols-4 gap-2">
        {CHOICES.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === opens}
            onClick={() => setOpens(n)}
            className={clsx(
              "min-h-11 cursor-pointer rounded-lg text-[0.9375rem] font-semibold tabular-nums ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 motion-reduce:transition-none",
              n === opens ? "bg-cyan-700 text-white ring-cyan-700" : "bg-white text-gray-900 ring-gray-300 hover:ring-cyan-700"
            )}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="mt-4 flex items-baseline justify-between border-t border-gray-200 pt-3">
        <span className="text-sm text-gray-600">You&apos;d pay</span>
        <span className="font-display text-2xl font-extrabold text-gray-900 tabular-nums" aria-live="polite">
          {usd(total)}
          <span className="text-sm font-medium text-gray-500">/month</span>
        </span>
      </div>
      {reloadStepCents > 0 && (
        <p className="mt-2 text-sm text-gray-600">
          About {reloads} {reloads === 1 ? "top-up" : "top-ups"} of {usd(reloadStepCents)}.
          {perReload > 0 && ` Every ${usd(reloadStepCents)} covers about ${perReload} opened estimates.`}
        </p>
      )}
    </div>
  );
}
