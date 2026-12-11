// src/components/marketing/Marketing.tsx — building blocks for the public marketing pages (home,
// /for-vendors, /wedding-vendors). The "less text" layout: a heading, one short line, then cards,
// numbered steps or a checklist. Knotly's cyan/gray theme; headings in `font-display`.
import clsx from "clsx";
import type { ReactNode } from "react";

/** Stroke icons drawn inline (24×24), so the pages need no icon package. */
const ICONS = {
  inbox: "M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z",
  pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  chat: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  dollar: "M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  chart: "M3 3v18h18M7 15l4-4 3 3 5-6",
  web: "M3 5h18v14H3zM3 9h18",
  guests: "M16 21v-2a4 4 0 0 0-8 0v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4",
  gift: "M20 12v10H4V12M2 7h20v5H2zM12 22V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z",
} as const;
export type IconName = keyof typeof ICONS;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={clsx("size-5", className)}>
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Small rounded label above a hero heading, with a dot. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p className={clsx("inline-flex items-center gap-2 rounded-full bg-cyan-50 px-3 py-1 text-sm font-semibold text-cyan-800 ring-1 ring-cyan-100", className)}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-cyan-500" />
      {children}
    </p>
  );
}

export function SectionHeading({ id, title, lead, className }: { id?: string; title: string; lead?: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <h2 id={id} className="font-display text-3xl font-bold tracking-tight text-gray-900">
        {title}
      </h2>
      {lead && <p className="mt-2 text-base text-gray-600">{lead}</p>}
    </div>
  );
}

/** Checkmark list: one short line per item. `tone="dark"` for the gray-900 bands. */
export function CheckList({ items, tone = "light", className }: { items: ReactNode[]; tone?: "light" | "dark"; className?: string }) {
  return (
    <ul className={clsx("space-y-2.5", className)}>
      {items.map((t, i) => (
        <li key={i} className={clsx("flex items-start gap-2.5 text-[0.9375rem] leading-6", tone === "dark" ? "text-gray-100" : "text-gray-800")}>
          <span aria-hidden="true" className={clsx("mt-0.5 flex size-5 flex-none items-center justify-center rounded-full", tone === "dark" ? "bg-cyan-400/20 text-cyan-300" : "bg-cyan-50 text-cyan-600")}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-3">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span className="flex size-9 flex-none items-center justify-center rounded-full bg-gray-900 font-display text-sm font-bold text-white">{n}</span>
  );
}

/** Numbered steps as cards in a row (stacked on phones). `tag` puts a small label above a step's
 *  title (the home page marks each step "Couple" or "Vendor"); `cols={2}` keeps two per row (for a narrow column). */
export function StepCards({ steps, cols = 3 }: { steps: { title: string; body: string; tag?: string }[]; cols?: 2 | 3 }) {
  return (
    <ol className={clsx("grid gap-4", cols === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-200/70">
          <StepNumber n={i + 1} />
          <div>
            {s.tag && <p className="mb-1 text-xs font-semibold tracking-wide text-cyan-700 uppercase">{s.tag}</p>}
            <h3 className="font-display text-lg font-bold tracking-tight text-gray-900">{s.title}</h3>
            <p className="mt-1 text-[0.9375rem] leading-6 text-gray-600">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Numbered steps joined by a line, top to bottom. */
export function StepTimeline({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <ol>
      {steps.map((s, i) => (
        <li key={s.title} className="flex gap-4">
          <div className="flex flex-col items-center">
            <StepNumber n={i + 1} />
            {i < steps.length - 1 && <span aria-hidden="true" className="w-0.5 flex-1 bg-gray-200" />}
          </div>
          <div className="pb-6">
            <h3 className="mt-1.5 font-display text-lg font-bold tracking-tight text-gray-900">{s.title}</h3>
            <p className="mt-1 text-[0.9375rem] leading-6 text-gray-600">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** White card with an icon tile, a short title and one line. */
export function IconCard({ icon, title, body, className }: { icon: IconName; title: string; body: ReactNode; className?: string }) {
  return (
    <div className={clsx("flex gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-200/70", className)}>
      <span className="flex size-11 flex-none items-center justify-center rounded-xl bg-cyan-50 text-cyan-600">
        <Icon name={icon} />
      </span>
      <div>
        <h3 className="font-display text-base font-bold tracking-tight text-gray-900">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-gray-600">{body}</p>
      </div>
    </div>
  );
}

/** A price or count shown big, with a short line next to it. */
export function BigNumber({ value, label, size = "lg", tone = "light" }: { value: string; label: ReactNode; size?: "md" | "lg"; tone?: "light" | "dark" }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className={clsx("font-display font-extrabold tracking-tight", size === "lg" ? "text-6xl leading-none" : "text-4xl leading-none", tone === "dark" ? "text-white" : "text-gray-900")}>
        {value}
      </span>
      <span className={clsx("text-base", tone === "dark" ? "text-gray-300" : "text-gray-600")}>{label}</span>
    </div>
  );
}

/** The dark gray-900 band used for vendor pitches and closing calls to action. */
export function DarkBand({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="rounded-3xl bg-gray-900 px-6 py-10 sm:px-10 sm:py-12">
      {eyebrow && <p className="text-xs font-semibold tracking-widest text-cyan-300 uppercase">{eyebrow}</p>}
      <h2 className="mt-3 max-w-2xl font-display text-3xl font-bold tracking-tight text-white">{title}</h2>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}

/** Questions that open one at a time. Plain <details>, so every answer stays in the HTML (SEO). */
export function FaqList({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="divide-y divide-gray-100 rounded-2xl bg-white px-5 shadow-sm ring-1 ring-gray-200/70">
      {items.map((f, i) => (
        <details key={f.q} name="faq" open={i === 0} className="group py-1">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-md py-3 font-semibold text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 [&::-webkit-details-marker]:hidden">
            {f.q}
            <span aria-hidden="true" className="flex-none text-xl text-cyan-700 transition-transform group-open:rotate-45 motion-reduce:transition-none">
              +
            </span>
          </summary>
          <p className="pb-4 text-[0.9375rem] leading-6 text-gray-600">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
