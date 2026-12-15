// src/components/home/HeroPicture.tsx — HP-3.2, the home page hero picture: the whole idea in one look.
// A couple's post on top, an arrow, then estimates from vendors coming in. Drawn in CSS (no
// screenshots to go stale), static on purpose: nothing to read before it moves. Names are made up.
import clsx from "clsx";
import type { ReactNode } from "react";

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2">
      <p className="text-[10px] font-medium tracking-wide text-gray-500 uppercase">{label}</p>
      <p className="text-sm font-semibold text-gray-900">{value}</p>
    </div>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return <span className="rounded-full bg-cyan-700 px-2.5 py-1 text-xs font-medium text-white">{children}</span>;
}

const ESTIMATES = [
  { name: "Lumen & Lace Studio", kind: "Photographer", price: "$3,400", tone: "bg-violet-100 text-violet-800" },
  { name: "Wildbloom Floral Co.", kind: "Florist", price: "$2,150", tone: "bg-rose-100 text-rose-800" },
  { name: "Queen City Beats", kind: "DJ", price: "$1,250", tone: "bg-amber-100 text-amber-800" },
];

export default function HeroPicture() {
  return (
    <figure className="relative" aria-label="Example: a couple posts their wedding and three vendors send prices">
      {/* Soft glow behind the cards */}
      <div aria-hidden className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-cyan-100 via-white to-amber-50 blur-2xl" />

      {/* 1. The couple's post */}
      <div className="rounded-3xl bg-white p-5 shadow-xl shadow-cyan-900/10 ring-1 ring-gray-900/5">
        <p className="text-xs font-semibold text-cyan-800">Your wedding</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Field label="Date" value="Sat, Oct 9 2027" />
          <Field label="City" value="Charlotte, NC" />
          <Field label="Guests" value="140" />
          <Field label="Budget" value="$28,000" />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Chip>Photographer</Chip>
          <Chip>Florist</Chip>
          <Chip>DJ</Chip>
        </div>
      </div>

      {/* 2. Arrow */}
      <div aria-hidden className="flex justify-center py-2 text-cyan-600">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-7">
          <path d="M12 4v16M6 14l6 6 6-6" />
        </svg>
      </div>

      {/* 3. Prices coming in */}
      <div className="rounded-3xl bg-white p-5 shadow-xl shadow-cyan-900/10 ring-1 ring-gray-900/5">
        <p className="text-xs font-semibold text-cyan-800">Prices from vendors free on your date</p>
        <ul className="mt-3 space-y-2">
          {ESTIMATES.map((e) => (
            <li key={e.name} className="flex items-center gap-3 rounded-xl p-2.5 ring-1 ring-gray-100">
              <span className={clsx("grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold", e.tone)}>{e.name[0]}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-gray-900">{e.name}</p>
                <p className="text-xs text-gray-500">{e.kind}</p>
              </div>
              <span className="text-sm font-semibold text-gray-900">{e.price}</span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
