// src/components/admin/dashboard/Bits.tsx — server-rendered pieces of the admin dashboard: the top
// filter bar (range, test vendors, Mine/All, environment), KPI tiles, the sign-up chart, badges.
// No chart library: plain SVG and Tailwind, so nothing extra ships to the browser.
import Link from "next/link";
import clsx from "clsx";
import { panelClasses } from "@/components/ui/fields";
import type { DateRange } from "@/lib/admin/time";

export type Filters = { range: DateRange; includeTest: boolean; who: "all" | "mine" | "unassigned" };

export function parseFilters(sp: Record<string, string | string[] | undefined>, range: DateRange, defaultWho: Filters["who"] = "all"): Filters {
  const who = sp.who === "mine" || sp.who === "unassigned" || sp.who === "all" ? sp.who : defaultWho;
  return { range, includeTest: sp.test === "1", who };
}

/** Same page with some query values changed (others kept, so links can be shared). */
export function withParams(path: string, sp: Record<string, string | string[] | undefined>, change: Record<string, string | null>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
  for (const [k, v] of Object.entries(change)) {
    if (v === null) q.delete(k);
    else q.set(k, v);
  }
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** One button inside a segmented group: slim, shares the group's outline. */
const seg = (on: boolean) =>
  clsx(
    "inline-flex h-7 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors",
    on ? "bg-cyan-700 text-white shadow-sm" : "text-gray-600 hover:bg-white hover:text-gray-900"
  );
const segGroup = "inline-flex shrink-0 rounded-full border border-gray-200 bg-gray-50 p-0.5";
const dateField = "h-7 rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-900 focus:border-cyan-700 focus:ring-1 focus:ring-cyan-700 focus:outline-hidden";
const RANGE_LABELS = { today: ["Today", "Today"], "7d": ["7d", "Last 7 days"], "30d": ["30d", "Last 30 days"], "90d": ["90d", "Last 90 days"] } as const;
const WHO_LABELS = { mine: "Mine", unassigned: "Unassigned", all: "All" } as const;

/**
 * Filter bar in three fixed lines (admin-dashboard-spec §1b):
 * 1. context badges (environment, release), 2. date range, 3. scope (test vendors, Mine/Unassigned/All).
 * A line scrolls sideways on narrow screens instead of wrapping.
 */
export function FilterBar({
  path,
  sp,
  filters,
  env,
  publicRelease,
  showRange = true,
  showWho = true,
}: {
  path: string;
  sp: Record<string, string | string[] | undefined>;
  filters: Filters;
  env: "PROD" | "PREVIEW" | "DEV";
  publicRelease: boolean;
  showRange?: boolean;
  showWho?: boolean;
}) {
  const r = filters.range;
  const line = "flex items-center gap-2 overflow-x-auto";
  return (
    <div className="mb-6 space-y-2">
      <div className={line}>
        <span
          className={clsx(
            "rounded-md px-2 py-0.5 text-xs font-bold tracking-wide",
            env === "PROD" ? "bg-red-600 text-white" : env === "PREVIEW" ? "bg-amber-200 text-amber-900" : "bg-gray-200 text-gray-700"
          )}
        >
          {env}
        </span>
        <span className="rounded-md bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-violet-200">
          {publicRelease ? "Public" : "Vendors only"}
        </span>
      </div>

      {showRange && (
        <div className={line}>
          <nav aria-label="Date range" className={segGroup}>
            {(["today", "7d", "30d", "90d"] as const).map((p) => (
              <Link
                key={p}
                href={withParams(path, sp, { range: p, from: null, to: null })}
                aria-current={r.preset === p ? "page" : undefined}
                aria-label={RANGE_LABELS[p][1]}
                title={RANGE_LABELS[p][1]}
                className={seg(r.preset === p)}
              >
                {RANGE_LABELS[p][0]}
              </Link>
            ))}
          </nav>
          <form action={path} className="flex shrink-0 items-center gap-1 text-xs">
            {Object.entries(sp).map(([k, v]) =>
              typeof v === "string" && !["from", "to", "range"].includes(k) ? <input key={k} type="hidden" name={k} value={v} /> : null
            )}
            <input type="date" name="from" defaultValue={r.preset === "custom" ? r.fromKey : ""} aria-label="From" className={dateField} />
            <span aria-hidden className="text-gray-400">–</span>
            <input type="date" name="to" defaultValue={r.preset === "custom" ? r.toKey : ""} aria-label="To" className={dateField} />
            <button
              className={clsx(
                "h-7 rounded-md px-2.5 text-xs font-medium ring-1 transition-colors",
                r.preset === "custom" ? "bg-cyan-700 text-white ring-cyan-700" : "bg-white text-gray-700 ring-gray-200 hover:ring-gray-300"
              )}
            >
              Go
            </button>
          </form>
        </div>
      )}

      <div className={line}>
        <Link
          href={withParams(path, sp, { test: filters.includeTest ? null : "1" })}
          role="switch"
          aria-checked={filters.includeTest}
          className="inline-flex h-7 shrink-0 items-center gap-2 text-xs font-medium text-gray-700"
        >
          <span
            aria-hidden
            className={clsx("relative h-4 w-7 rounded-full transition-colors", filters.includeTest ? "bg-cyan-700" : "bg-gray-300")}
          >
            <span
              className={clsx(
                "absolute top-0.5 size-3 rounded-full bg-white shadow-sm transition-all",
                filters.includeTest ? "left-3.5" : "left-0.5"
              )}
            />
          </span>
          Include test vendors
        </Link>
        {showWho && (
          <nav aria-label="Assigned to" className={segGroup}>
            {(["mine", "unassigned", "all"] as const).map((w) => (
              <Link
                key={w}
                href={withParams(path, sp, { who: w })}
                aria-current={filters.who === w ? "page" : undefined}
                className={seg(filters.who === w)}
              >
                {WHO_LABELS[w]}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  delta,
  href,
}: {
  label: string;
  value: string | number;
  sub?: string;
  delta?: { text: string; dir: "up" | "down" | "flat" } | null;
  href?: string;
}) {
  const inner = (
    <>
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-gray-900">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-gray-500">{sub}</p>}
      {delta && (
        <p className={clsx("mt-0.5 text-xs", delta.dir === "up" ? "text-emerald-700" : delta.dir === "down" ? "text-red-700" : "text-gray-500")}>
          {delta.dir === "up" ? "▲ " : delta.dir === "down" ? "▼ " : ""}
          {delta.text}
        </p>
      )}
    </>
  );
  return href ? (
    <Link href={href} className={clsx(panelClasses, "block p-4 hover:ring-cyan-300")}>
      {inner}
    </Link>
  ) : (
    <div className={clsx(panelClasses, "p-4")}>{inner}</div>
  );
}

const SOURCE_COLORS = { direct: "#5037C3", referral: "#DFB33A", google: "#0e7490" } as const;

/** Stacked bars (sign-ups by source) with a line for cumulative verified vendors. */
export function SignupChart({
  buckets,
  weekly,
}: {
  buckets: { key: string; referral: number; google: number; direct: number; verified: number }[];
  weekly: boolean;
}) {
  const W = 640;
  const H = 160;
  const pad = { l: 24, r: 28, t: 8, b: 22 };
  const maxBar = Math.max(1, ...buckets.map((b) => b.referral + b.google + b.direct));
  const maxLine = Math.max(1, ...buckets.map((b) => b.verified));
  const bw = (W - pad.l - pad.r) / Math.max(1, buckets.length);
  const y = (v: number) => H - pad.b - (v / maxBar) * (H - pad.t - pad.b);
  const yl = (v: number) => H - pad.b - (v / maxLine) * (H - pad.t - pad.b);
  const total = buckets.reduce((n, b) => n + b.referral + b.google + b.direct, 0);
  const every = Math.ceil(buckets.length / 8);
  const line = buckets.map((b, i) => `${pad.l + bw * i + bw / 2},${yl(b.verified)}`).join(" ");
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${total} vendor sign-ups ${weekly ? "per week" : "per day"}, with cumulative verified vendors`}>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="#e5e7eb" />
        <text x={pad.l - 4} y={pad.t + 8} textAnchor="end" className="fill-gray-400 text-[10px]">
          {maxBar}
        </text>
        <text x={W - pad.r + 4} y={pad.t + 8} className="fill-emerald-600 text-[10px]">
          {maxLine}
        </text>
        {buckets.map((b, i) => {
          let base = 0;
          const x = pad.l + bw * i + bw * 0.15;
          return (
            <g key={b.key}>
              {(["direct", "referral", "google"] as const).map((s) => {
                const v = b[s];
                if (!v) return null;
                const top = y(base + v);
                const rect = <rect key={s} x={x} y={top} width={bw * 0.7} height={y(base) - top} fill={SOURCE_COLORS[s]} rx={1.5} />;
                base += v;
                return rect;
              })}
              {i % every === 0 && (
                <text x={pad.l + bw * i + bw / 2} y={H - 6} textAnchor="middle" className="fill-gray-400 text-[10px]">
                  {b.key.slice(5)}
                </text>
              )}
              <title>{`${b.key}: ${b.direct} direct, ${b.referral} referral, ${b.google} Google; ${b.verified} verified so far`}</title>
            </g>
          );
        })}
        <polyline points={line} fill="none" stroke="#059669" strokeWidth={1.5} />
      </svg>
      <figcaption className="mt-1 flex flex-wrap gap-3 text-xs text-gray-600">
        {(Object.keys(SOURCE_COLORS) as (keyof typeof SOURCE_COLORS)[]).map((s) => (
          <span key={s} className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: SOURCE_COLORS[s] }} aria-hidden />
            {s === "direct" ? "Direct" : s === "referral" ? "Referral" : "Google"}
          </span>
        ))}
        <span className="flex items-center gap-1">
          <span className="h-0.5 w-3 bg-emerald-600" aria-hidden />
          Verified (all time, right axis)
        </span>
      </figcaption>
    </figure>
  );
}

export function Badge({ tone = "gray", children }: { tone?: "gray" | "green" | "amber" | "red" | "violet"; children: React.ReactNode }) {
  const tones = {
    gray: "bg-gray-100 text-gray-700",
    green: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
    amber: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
    red: "bg-red-50 text-red-700 ring-1 ring-red-200",
    violet: "bg-violet-50 text-violet-800 ring-1 ring-violet-200",
  };
  return <span className={clsx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold", tones[tone])}>{children}</span>;
}

export function ReadinessBar({ pct }: { pct: number }) {
  return (
    <span className="flex items-center gap-2" title={`${pct}% ready`}>
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-gray-100" aria-hidden>
        <span className={clsx("block h-full", pct >= 100 ? "bg-emerald-500" : "bg-[#5037C3]")} style={{ width: `${pct}%` }} />
      </span>
      <span className="text-xs text-gray-600">{pct >= 100 ? "✔ Activated" : `${pct}%`}</span>
    </span>
  );
}

export const money = (cents: number) => `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: cents % 100 ? 2 : 0 })}`;
