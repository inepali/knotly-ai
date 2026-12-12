// src/lib/direct-requests.ts — direct requests (client-direct-request-spec.md): the low-offer
// warning and shared helpers. The rules live in the database (20261212120000_direct_requests.sql);
// thresholds and fees come from Admin → Pricing, never from this file.
import type { SupabaseClient } from "@supabase/supabase-js";
import { categoryLabel } from "@/lib/categories";

export type OfferSource = "metro" | "all" | "vendor" | "none";

/** What offer_check() returns: the price to compare against and whether to warn. Whole USD. */
export type OfferCheck = {
  marketPrice: number | null;
  source: OfferSource;
  vendorFrom: number | null;
  warn: boolean;
  thresholdPct: number | null;
};

type OfferRow = {
  market_price: number | null;
  source: string | null;
  vendor_from: number | null;
  warn: boolean | null;
  threshold_pct: number | null;
};

const SOURCES: ReadonlySet<string> = new Set(["metro", "all", "vendor", "none"]);

/** Whole dollars: 2600 → "$2,600". */
export const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function toOfferCheck(row: OfferRow | null | undefined): OfferCheck {
  return {
    marketPrice: row?.market_price ?? null,
    source: row?.source && SOURCES.has(row.source) ? (row.source as OfferSource) : "none",
    vendorFrom: row?.vendor_from ?? null,
    warn: row?.warn === true,
    thresholdPct: row?.threshold_pct ?? null,
  };
}

/** The low-offer check for one vendor. Null when it can't be read (the form then shows nothing). */
export async function loadOfferCheck(
  sb: SupabaseClient,
  input: { vendorId: string; metro: string | null; hours: number | null; offer: number | null }
): Promise<OfferCheck | null> {
  const { data, error } = await sb.rpc("offer_check", {
    p_vendor: input.vendorId,
    p_metro: input.metro,
    p_hours: input.hours,
    p_offer: input.offer,
  });
  if (error) return null;
  const row = (Array.isArray(data) ? data[0] : data) as OfferRow | null | undefined;
  return toOfferCheck(row);
}

/**
 * The warning shown under the offered amount (advice only, never blocks sending). Empty when the
 * offer is fine or there's nothing to compare against.
 */
export function lowOfferLines(
  check: OfferCheck | null,
  ctx: { category: string; vendorName: string; offer: number | null; hours?: number | null; metroLabel?: string | null }
): string[] {
  if (!check || !check.warn || check.marketPrice == null || ctx.offer == null) return [];
  const higherStart = check.vendorFrom != null && check.vendorFrom > ctx.offer;
  if (check.source === "vendor") {
    return [`${ctx.vendorName}'s packages start at ${dollars(check.marketPrice)}. Offers well below that are more likely to be declined.`];
  }
  const where = check.source === "metro" && ctx.metroLabel ? ` in ${ctx.metroLabel}` : "";
  const forHours = ctx.hours ? ` for ${ctx.hours} hour${ctx.hours === 1 ? "" : "s"}` : "";
  const lines = [
    `${categoryLabel(ctx.category)} pricing${where} is usually around ${dollars(check.marketPrice)}${forHours}. Offers well below that are more likely to be declined.`,
  ];
  if (higherStart) lines.push(`${ctx.vendorName}'s packages start at ${dollars(check.vendorFrom!)}.`);
  return lines;
}

/** How the vendor's card compares the offer (vendor side, §3). Null when there's nothing to say. */
export function offerComparison(
  offer: number | null,
  pkg: { name: string; price: number } | null,
  check: OfferCheck | null
): string | null {
  if (offer == null) return null;
  const parts: string[] = [];
  if (pkg) {
    const diff = offer - pkg.price;
    parts.push(
      diff === 0
        ? `Offer matches your ${pkg.name} (${dollars(pkg.price)})`
        : `Offer is ${dollars(Math.abs(diff))} ${diff < 0 ? "below" : "above"} your ${pkg.name} (${dollars(pkg.price)})`
    );
  }
  if (check && check.marketPrice != null && (check.source === "metro" || check.source === "all")) {
    const pct = Math.round((offer / check.marketPrice) * 100);
    parts.push(
      pct >= 90 && pct <= 110 ? "about the market median" : pct < 90 ? `${100 - pct}% under the market median` : `${pct - 100}% over the market median`
    );
  }
  return parts.length ? parts.join(", ") + "." : null;
}
