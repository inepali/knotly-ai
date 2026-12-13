// src/components/home/HomePromos.tsx — the four homepage promo templates (home-promos-spec.md):
//   A bar         slim full-width strip, optional dismiss
//   B spotlight   big headline, promo code, optional countdown
//   C cards       up to 3 cards in a row (one per promo)
//   D big_number  one large figure beside the headline
// Used by the home page and by the admin preview, so what admins see is what visitors get.
import Link from "next/link";
import clsx from "clsx";
import type { HomePromo, PromoBlock, PromoKind } from "@/lib/home-promos";
import { KIND_LABELS } from "@/lib/home-promos";
import { Countdown, Dismissible } from "./PromoClient";

/** Colors per kind: announcement = cyan (brand), promotion = emerald, special = rose. */
const TONE: Record<PromoKind, { bar: string; barSoft: string; soft: string; ring: string; ink: string; inkSoft: string; solid: string; pill: string; close: string }> = {
  announcement: {
    bar: "bg-cyan-900 text-white",
    barSoft: "text-cyan-100",
    soft: "bg-cyan-50",
    ring: "ring-cyan-200",
    ink: "text-cyan-950",
    inkSoft: "text-cyan-800",
    solid: "bg-cyan-700 text-white hover:bg-cyan-800",
    pill: "bg-cyan-700 text-white",
    close: "text-cyan-100 hover:bg-white/10",
  },
  promotion: {
    bar: "bg-emerald-900 text-white",
    barSoft: "text-emerald-100",
    soft: "bg-emerald-50",
    ring: "ring-emerald-200",
    ink: "text-emerald-950",
    inkSoft: "text-emerald-800",
    solid: "bg-emerald-700 text-white hover:bg-emerald-800",
    pill: "bg-emerald-700 text-white",
    close: "text-emerald-100 hover:bg-white/10",
  },
  special: {
    bar: "bg-rose-900 text-white",
    barSoft: "text-rose-100",
    soft: "bg-rose-50",
    ring: "ring-rose-200",
    ink: "text-rose-950",
    inkSoft: "text-rose-800",
    solid: "bg-rose-700 text-white hover:bg-rose-800",
    pill: "bg-rose-700 text-white",
    close: "text-rose-100 hover:bg-white/10",
  },
};

const ICON: Record<PromoKind, string> = {
  announcement: "M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13",
  promotion: "M9 15l6-6M9.5 9.5h.01M14.5 14.5h.01M5 7.2V5a2 2 0 0 1 2-2h2.2l1.4-1.4a2 2 0 0 1 2.8 0L14.8 3H17a2 2 0 0 1 2 2v2.2l1.4 1.4a2 2 0 0 1 0 2.8L19 12.8V15a2 2 0 0 1-2 2h-2.2l-1.4 1.4a2 2 0 0 1-2.8 0L9.2 17H7a2 2 0 0 1-2-2v-2.2l-1.4-1.4a2 2 0 0 1 0-2.8z",
  special: "M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6l-5 3.6 1.9-5.8L4 8.8h6.1z",
};

function KindIcon({ kind, className }: { kind: PromoKind; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={clsx("size-6 shrink-0", className)}>
      <path d={ICON[kind]} />
    </svg>
  );
}

/** Internal links use next/link; outside links open in a new tab. Inert in the admin preview. */
function Cta({ p, className, preview }: { p: HomePromo; className: string; preview?: boolean }) {
  if (!p.cta_label || !p.cta_href) return null;
  const inner = (
    <>
      {p.cta_label} <span aria-hidden="true">→</span>
    </>
  );
  const cls = clsx("inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-5 text-base font-semibold whitespace-nowrap transition-colors", className);
  if (preview) return <span className={cls}>{inner}</span>;
  if (p.cta_href.startsWith("/"))
    return (
      <Link href={p.cta_href} className={cls}>
        {inner}
      </Link>
    );
  return (
    <a href={p.cta_href} target="_blank" rel="noopener noreferrer" className={cls}>
      {inner}
    </a>
  );
}

/** A · slim bar */
export function PromoBar({ p, preview }: { p: HomePromo; preview?: boolean }) {
  const t = TONE[p.kind];
  return (
    <Dismissible storageKey={`knotly-promo-${p.id}-${p.updated_at ?? ""}`} enabled={p.dismissible && !preview} tone={t.close}>
      <div className={clsx("flex flex-col gap-3 rounded-2xl px-5 py-4 sm:flex-row sm:items-center sm:gap-5 sm:px-6", t.bar, p.dismissible && "pr-14")}>
        <KindIcon kind={p.kind} className={t.barSoft} />
        <p className="flex-1 font-display text-lg font-bold leading-snug sm:text-xl">
          {p.badge && <span className={clsx("mr-2 align-middle text-xs font-semibold uppercase tracking-wide", t.barSoft)}>{p.badge}</span>}
          {p.headline}
          {p.body && <span className={clsx("ml-2 font-sans text-base font-normal", t.barSoft)}>{p.body}</span>}
        </p>
        <Cta p={p} preview={preview} className="bg-white text-gray-900 hover:bg-gray-100" />
      </div>
    </Dismissible>
  );
}

/** B · spotlight with promo code and countdown */
export function PromoSpotlight({ p, preview }: { p: HomePromo; preview?: boolean }) {
  const t = TONE[p.kind];
  const side = p.promo_code || (p.show_countdown && p.ends_at);
  return (
    <div className={clsx("grid gap-6 rounded-3xl p-6 ring-1 sm:p-8", t.soft, t.ring, side && "md:grid-cols-[1fr_auto] md:items-center")}>
      <div>
        <span className={clsx("inline-flex rounded-full px-3 py-1 text-xs font-semibold", t.pill)}>{p.badge || KIND_LABELS[p.kind]}</span>
        <h2 className={clsx("mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl", t.ink)}>{p.headline}</h2>
        {p.body && <p className={clsx("mt-2 max-w-2xl text-lg", t.inkSoft)}>{p.body}</p>}
        <Cta p={p} preview={preview} className={clsx("mt-5", t.solid)} />
      </div>
      {side && (
        <div className={clsx("flex flex-col items-start gap-3 md:items-center", t.ink)}>
          {p.promo_code && (
            <div className="text-center">
              <p className={clsx("text-xs font-medium uppercase tracking-wide", t.inkSoft)}>Use code</p>
              <p className="mt-1 rounded-xl border-2 border-dashed border-current bg-white px-5 py-2 font-mono text-2xl font-bold tracking-wider select-all">{p.promo_code}</p>
            </div>
          )}
          {p.show_countdown && p.ends_at && <Countdown endsAt={p.ends_at} className="flex gap-2" />}
        </div>
      )}
    </div>
  );
}

/** C · card strip (1–3 promos) */
export function PromoCards({ promos, preview }: { promos: HomePromo[]; preview?: boolean }) {
  return (
    <div className={clsx("grid gap-4", promos.length >= 3 ? "md:grid-cols-3" : promos.length === 2 ? "md:grid-cols-2" : "")}>
      {promos.map((p) => {
        const t = TONE[p.kind];
        return (
          <div key={p.id} className={clsx("flex flex-col rounded-2xl p-6 ring-1", t.soft, t.ring)}>
            <KindIcon kind={p.kind} className={t.inkSoft} />
            <p className={clsx("mt-3 text-xs font-semibold uppercase tracking-wide", t.inkSoft)}>{p.badge || KIND_LABELS[p.kind]}</p>
            <h3 className={clsx("mt-1 font-display text-2xl font-bold leading-tight", t.ink)}>{p.headline}</h3>
            {p.body && <p className={clsx("mt-2 text-base", t.inkSoft)}>{p.body}</p>}
            {p.cta_label && (
              <div className="mt-auto pt-4">
                <Cta p={p} preview={preview} className={clsx("min-h-10 px-4 text-sm", t.solid)} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** D · big number */
export function PromoBigNumber({ p, preview }: { p: HomePromo; preview?: boolean }) {
  const t = TONE[p.kind];
  return (
    <div className="flex flex-col gap-5 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-200/70 sm:p-8 md:flex-row md:items-center md:gap-8">
      <p className={clsx("font-display text-6xl font-extrabold leading-none tracking-tight sm:text-7xl", t.inkSoft)}>{p.big_value}</p>
      <div className="flex-1 border-gray-200 md:border-l md:pl-8">
        {p.badge && <p className={clsx("text-xs font-semibold uppercase tracking-wide", t.inkSoft)}>{p.badge}</p>}
        <h2 className="mt-1 font-display text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">{p.headline}</h2>
        {p.body && <p className="mt-2 text-lg text-gray-600">{p.body}</p>}
      </div>
      <Cta p={p} preview={preview} className={t.solid} />
    </div>
  );
}

export function PromoBlockView({ block, preview }: { block: PromoBlock; preview?: boolean }) {
  if (block.kind === "cards") return <PromoCards promos={block.promos} preview={preview} />;
  const p = block.promo;
  if (p.template === "bar") return <PromoBar p={p} preview={preview} />;
  if (p.template === "spotlight") return <PromoSpotlight p={p} preview={preview} />;
  return <PromoBigNumber p={p} preview={preview} />;
}

/** The home page section. Renders nothing when no promo is live, so the hero moves back up. */
export default function HomePromos({ blocks }: { blocks: PromoBlock[] }) {
  if (blocks.length === 0) return null;
  return (
    <section aria-label="News and offers" className="space-y-4 pt-6 sm:pt-8">
      {blocks.map((b) => (
        <PromoBlockView key={b.kind === "cards" ? `cards-${b.promos[0].id}` : b.promo.id} block={b} />
      ))}
    </section>
  );
}
