// src/components/home/PromoClient.tsx — the two promo bits that need the browser: the live
// countdown (template B) and the dismiss button (template A). Everything else renders on the server.
"use client";
import { useEffect, useState, type ReactNode } from "react";

function left(endsAt: string, now: number) {
  const ms = Math.max(0, new Date(endsAt).getTime() - now);
  return { d: Math.floor(ms / 86_400_000), h: Math.floor(ms / 3_600_000) % 24, m: Math.floor(ms / 60_000) % 60, done: ms === 0 };
}

/** "04d 11h 32m", ticking each minute. Hides itself once the time is up. */
export function Countdown({ endsAt, className }: { endsAt: string; className?: string }) {
  // Start with null so server and first client render match; fill in after mount.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (now === null) return <div className={className} aria-hidden="true" style={{ minHeight: 32 }} />;
  const t = left(endsAt, now);
  if (t.done) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <div className={className} role="timer" aria-label={`Ends in ${t.d} days, ${t.h} hours and ${t.m} minutes`}>
      {[
        [pad(t.d), "days"],
        [pad(t.h), "hrs"],
        [pad(t.m), "min"],
      ].map(([v, unit]) => (
        <span key={unit} className="flex min-w-14 flex-col items-center rounded-lg bg-white px-2 py-1.5 ring-1 ring-black/5">
          <span className="font-display text-xl font-extrabold tabular-nums">{v}</span>
          <span className="text-[11px] uppercase tracking-wide opacity-80">{unit}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * Wraps a bar the visitor can close. Remembered per promo version in this browser, so editing the
 * promo shows it again. Storage can be blocked; then it just closes for this page view.
 */
export function Dismissible({ storageKey, enabled, children, tone }: { storageKey: string; enabled: boolean; children: ReactNode; tone: string }) {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    // Read after mount (in a callback) so the server render and first client render match.
    const t = setTimeout(() => {
      try {
        if (window.localStorage.getItem(storageKey) === "1") setHidden(true);
      } catch {
        /* storage blocked */
      }
    }, 0);
    return () => clearTimeout(t);
  }, [enabled, storageKey]);
  if (hidden) return null;
  return (
    <div className="relative">
      {children}
      {enabled && (
        <button
          type="button"
          aria-label="Dismiss"
          onClick={() => {
            setHidden(true);
            try {
              window.localStorage.setItem(storageKey, "1");
            } catch {
              /* storage blocked */
            }
          }}
          className={`absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-2 ${tone}`}
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}
