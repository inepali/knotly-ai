// src/components/home/HeroShowcase.tsx — the home page hero's feature slider: one small, drawn-in-CSS
// preview per feature (no screenshots to go stale). Autoplays every 5s, pauses on hover, focus or
// when the tab is hidden, and never autoplays for people who prefer reduced motion. Swipe, arrow
// keys, the dots and the prev/next buttons all work. Vendor and couple names are made up.
"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode, createContext, useContext } from "react";
import clsx from "clsx";

// "Reduce motion" in the OS settings: read without a setState-in-effect (false on the server).
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const prefersReducedMotion = () => window.matchMedia(REDUCED_MOTION).matches;
function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

type Slide = { key: string; tag: string; title: string; body: string; preview: ReactNode };

const AUTOPLAY_MS = 5000;

// The vendor lead fee from Admin → Pricing ("$1.99"), passed in by the home page; null = not known.
const LeadFee = createContext<string | null>(null);
function LeadFeeNote() {
  const fee = useContext(LeadFee);
  return (
    <p className="text-center text-xs text-gray-500">
      Free to join · {fee ? `pay ${fee} only` : "pay a small fee only"} when a couple opens your estimate
    </p>
  );
}

export default function HeroShowcase({ leadFee = null }: { leadFee?: string | null }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
  const touchX = useRef<number | null>(null);
  const n = SLIDES.length;
  const go = useCallback((to: number) => setI(((to % n) + n) % n), [n]);

  useEffect(() => {
    if (paused || reduced) return;
    const t = window.setInterval(() => {
      if (!document.hidden) setI((x) => (x + 1) % n);
    }, AUTOPLAY_MS);
    return () => window.clearInterval(t);
  }, [paused, reduced, n]);

  const s = SLIDES[i];
  return (
    <LeadFee.Provider value={leadFee}>
    <section
      aria-roledescription="carousel"
      aria-label="What you can do on Knotly"
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(i + 1);
        if (e.key === "ArrowLeft") go(i - 1);
      }}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 40) go(i + (dx < 0 ? 1 : -1));
        touchX.current = null;
      }}
    >
      {/* Soft glow behind the card */}
      <div aria-hidden className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-cyan-100 via-white to-amber-50 blur-2xl" />

      <div className="overflow-hidden rounded-3xl bg-white shadow-xl shadow-cyan-900/10 ring-1 ring-gray-900/5">
        {/* Window chrome */}
        <div className="flex items-center gap-1.5 border-b border-gray-100 px-4 py-3">
          <span className="size-2.5 rounded-full bg-gray-200" />
          <span className="size-2.5 rounded-full bg-gray-200" />
          <span className="size-2.5 rounded-full bg-gray-200" />
          <span className="ml-3 rounded-full bg-cyan-50 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-800">{s.tag}</span>
        </div>

        {/* Slides: all rendered, one visible, so heights don't jump */}
        <div className="grid">
          {SLIDES.map((sl, k) => (
            <div
              key={sl.key}
              role="group"
              aria-roledescription="slide"
              aria-label={`${k + 1} of ${n}: ${sl.title}`}
              aria-hidden={k !== i}
              inert={k !== i}
              className={clsx(
                "col-start-1 row-start-1 p-5 sm:p-6 motion-safe:transition-all motion-safe:duration-500",
                k === i ? "translate-x-0 opacity-100" : k < i ? "-translate-x-6 opacity-0" : "translate-x-6 opacity-0"
              )}
            >
              <div className="min-h-[15.5rem]">{sl.preview}</div>
              <h3 className="mt-5 text-lg font-semibold text-gray-900">{sl.title}</h3>
              <p className="mt-1 text-sm text-gray-600">{sl.body}</p>
            </div>
          ))}
        </div>

        {/* Controls */}
        <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3">
          <div className="flex gap-1.5" role="tablist" aria-label="Choose a feature">
            {SLIDES.map((sl, k) => (
              <button
                key={sl.key}
                type="button"
                role="tab"
                aria-selected={k === i}
                aria-label={sl.title}
                onClick={() => go(k)}
                className={clsx(
                  "h-2 rounded-full transition-all",
                  k === i ? "w-6 bg-cyan-500" : "w-2 bg-gray-200 hover:bg-gray-300"
                )}
              />
            ))}
          </div>
          <div className="flex gap-1">
            <button type="button" onClick={() => go(i - 1)} aria-label="Previous feature" className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100">
              <Chevron dir="left" />
            </button>
            <button type="button" onClick={() => go(i + 1)} aria-label="Next feature" className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100">
              <Chevron dir="right" />
            </button>
          </div>
        </div>
      </div>
    </section>
    </LeadFee.Provider>
  );
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="size-4" aria-hidden>
      <path d={dir === "left" ? "M12.5 15 7.5 10l5-5" : "M7.5 5l5 5-5 5"} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ---- Previews -------------------------------------------------------------------------------

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-gray-50 px-3 py-2">
      <p className="text-[10px] font-medium tracking-wide text-gray-500 uppercase">{label}</p>
      <p className="text-sm font-semibold text-gray-900">{value}</p>
    </div>
  );
}

function Chip({ children, on }: { children: ReactNode; on?: boolean }) {
  return (
    <span className={clsx("rounded-full px-2.5 py-1 text-xs font-medium", on ? "bg-cyan-700 text-white" : "bg-gray-100 text-gray-600")}>
      {children}
    </span>
  );
}

const PostPreview = (
  <div className="space-y-3">
    <div className="grid grid-cols-2 gap-2">
      <Field label="Date" value="Sat, Oct 9 2027" />
      <Field label="Metro Area" value="Charlotte, NC" />
      <Field label="Guests" value="140" />
      <Field label="Budget" value="$28,000" />
    </div>
    <div className="flex flex-wrap gap-1.5">
      <Chip on>Photographer</Chip>
      <Chip on>Florist</Chip>
      <Chip on>DJ</Chip>
      <Chip>Caterer</Chip>
      <Chip>Venue</Chip>
    </div>
    <div className="rounded-xl bg-cyan-700 py-2.5 text-center text-sm font-semibold text-white">Post to vendors →</div>
  </div>
);

const ESTIMATES = [
  { name: "Lumen & Lace Studio", kind: "Photographer", price: "$3,400", tone: "bg-violet-100 text-violet-800" },
  { name: "Wildbloom Floral Co.", kind: "Florist", price: "$2,150", tone: "bg-rose-100 text-rose-800" },
  { name: "Queen City Beats", kind: "DJ", price: "$1,250", tone: "bg-amber-100 text-amber-800" },
];
const EstimatesPreview = (
  <ul className="space-y-2.5">
    {ESTIMATES.map((e) => (
      <li
        key={e.name}
        className="flex items-center gap-3 rounded-xl p-3 ring-1 ring-gray-100"
      >
        <span className={clsx("grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold", e.tone)}>{e.name[0]}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-gray-900">{e.name}</p>
          <p className="text-xs text-gray-500">{e.kind} · free on your date</p>
        </div>
        <span className="text-sm font-semibold text-gray-900">{e.price}</span>
      </li>
    ))}
    <p className="pt-1 text-center text-xs text-gray-500">3 of 5 estimates in · more on the way</p>
  </ul>
);

const ChatPreview = (
  <div className="space-y-2.5 text-sm">
    <div className="flex items-center gap-2">
      <span className="grid size-8 place-items-center rounded-full bg-cyan-100 text-sm font-semibold text-cyan-800">M</span>
      <div>
        <p className="text-sm font-semibold text-gray-900">Maya</p>
        <p className="text-[11px] text-gray-500">AI assistant for Lumen &amp; Lace Studio</p>
      </div>
    </div>
    <p className="ml-10 w-fit rounded-2xl rounded-br-sm bg-cyan-700 px-3 py-2 text-white">Do you travel to Asheville?</p>
    <p className="mr-8 rounded-2xl rounded-bl-sm bg-gray-100 px-3 py-2 text-gray-900">
      Yes! Travel within 150 miles is included in every package. What&apos;s your date?
    </p>
    <p className="ml-10 w-fit rounded-2xl rounded-br-sm bg-cyan-700 px-3 py-2 text-white">October 9, 2027</p>
    <p className="mr-8 rounded-2xl rounded-bl-sm bg-gray-100 px-3 py-2 text-gray-900">That date looks open. Want a quote?</p>
  </div>
);

const BUDGET = [
  { k: "Venue", spent: 82 },
  { k: "Photography", spent: 100 },
  { k: "Flowers", spent: 54 },
  { k: "Music", spent: 30 },
];
const BudgetPreview = (
  <div className="space-y-3">
    <div className="flex items-end justify-between">
      <div>
        <p className="text-[10px] font-medium tracking-wide text-gray-500 uppercase">Booked so far</p>
        <p className="text-2xl font-semibold text-gray-900">$17,950</p>
      </div>
      <p className="text-xs text-gray-500">of $28,000</p>
    </div>
    {BUDGET.map((b) => (
      <div key={b.k}>
        <div className="flex justify-between text-xs text-gray-600">
          <span>{b.k}</span>
          <span>{b.spent === 100 ? "Booked ✓" : `${b.spent}%`}</span>
        </div>
        <div className="mt-1 h-2 rounded-full bg-gray-100">
          <div className={clsx("h-2 rounded-full", b.spent === 100 ? "bg-emerald-500" : "bg-cyan-500")} style={{ width: `${b.spent}%` }} />
        </div>
      </div>
    ))}
  </div>
);

const WebsitePreview = (
  <div className="overflow-hidden rounded-2xl ring-1 ring-gray-100">
    <div className="bg-gradient-to-br from-rose-100 via-amber-50 to-cyan-50 px-4 py-6 text-center">
      <p className="text-[11px] tracking-[0.2em] text-gray-500 uppercase">October 9, 2027 · Asheville</p>
      <p className="mt-1 font-serif text-2xl text-gray-900">Priya &amp; Daniel</p>
    </div>
    <div className="space-y-2 p-3">
      <div className="flex gap-2 text-xs">
        <span className="rounded-full bg-gray-100 px-2.5 py-1">Our story</span>
        <span className="rounded-full bg-gray-100 px-2.5 py-1">Schedule</span>
        <span className="rounded-full bg-gray-100 px-2.5 py-1">Registry</span>
      </div>
      <div className="flex items-center justify-between rounded-xl bg-gray-50 px-3 py-2 text-sm">
        <span className="text-gray-700">Will you join us?</span>
        <span className="flex gap-1.5">
          <span className="rounded-lg bg-cyan-700 px-2.5 py-1 text-xs font-semibold text-white">Yes</span>
          <span className="rounded-lg bg-white px-2.5 py-1 text-xs ring-1 ring-gray-200">No</span>
        </span>
      </div>
      <p className="text-center text-xs text-gray-500">98 of 140 guests replied</p>
    </div>
  </div>
);

const GUESTS = [
  { n: "The Patels", c: "4 · Yes", t: "Table 3" },
  { n: "Aunt Rosa", c: "1 · Yes", t: "Table 1" },
  { n: "Jordan & Sam", c: "2 · Waiting", t: "—" },
  { n: "The Nguyens", c: "3 · Yes", t: "Table 3" },
];
const GuestsPreview = (
  <div>
    <div className="mb-2 grid grid-cols-3 gap-2 text-center">
      <Field label="Invited" value="140" />
      <Field label="Coming" value="112" />
      <Field label="Tables" value="14" />
    </div>
    <ul className="divide-y divide-gray-100 rounded-xl ring-1 ring-gray-100">
      {GUESTS.map((g) => (
        <li key={g.n} className="flex items-center justify-between px-3 py-2 text-sm">
          <span className="font-medium text-gray-900">{g.n}</span>
          <span className="text-xs text-gray-500">{g.c}</span>
          <span className="text-xs font-medium text-cyan-700">{g.t}</span>
        </li>
      ))}
    </ul>
  </div>
);

const VendorPreview = (
  <div className="space-y-2.5">
    <div className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2.5">
      <div>
        <p className="text-sm font-semibold text-gray-900">New lead · Oct 9, 2027</p>
        <p className="text-xs text-gray-600">140 guests · Charlotte · budget fits</p>
      </div>
      <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">New</span>
    </div>
    <div className="rounded-xl p-3 ring-1 ring-gray-100">
      <p className="text-xs font-medium text-gray-500">Your agent drafted an estimate</p>
      <p className="mt-1 text-sm text-gray-900">Full-day package with second shooter: <strong>$3,400</strong></p>
      <div className="mt-2 flex gap-2">
        <span className="rounded-lg bg-cyan-700 px-2.5 py-1 text-xs font-semibold text-white">Approve &amp; send</span>
        <span className="rounded-lg px-2.5 py-1 text-xs ring-1 ring-gray-200">Edit</span>
      </div>
    </div>
    <LeadFeeNote />
  </div>
);

const SLIDES: Slide[] = [
  { key: "post", tag: "Post once", title: "Post your wedding once", body: "Date, city, guests, budget and the vendors you need. That's it.", preview: PostPreview },
  { key: "estimates", tag: "Estimates", title: "Vendors who fit come to you", body: "Only vendors free on your date and within budget send estimates.", preview: EstimatesPreview },
  { key: "chat", tag: "Ask a vendor", title: "Ask any vendor, any time", body: "Each vendor's assistant answers from their own info, day or night.", preview: ChatPreview },
  { key: "budget", tag: "Budget", title: "Keep your budget honest", body: "See what's booked and what's left, category by category.", preview: BudgetPreview },
  { key: "website", tag: "Website & RSVP", title: "Your wedding website and RSVPs", body: "A beautiful site with RSVPs your guests can answer in seconds.", preview: WebsitePreview },
  { key: "guests", tag: "Guests", title: "Guest list and seating", body: "Track replies, plus-ones and tables in one list.", preview: GuestsPreview },
  { key: "vendors", tag: "For vendors", title: "For vendors: leads that fit", body: "Your AI agent drafts estimates; you approve. Pay only for real interest.", preview: VendorPreview },
];
