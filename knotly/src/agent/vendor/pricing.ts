// src/agent/vendor/pricing.ts
import type { Decision } from "./decide";
import type { VendorCtx } from "./context";

export const TRAVEL_FEE_LABEL = "Travel fee";
export const ACCOMMODATION_LABEL = "Accommodation";

/** The vendor's per-estimate choice on an out-of-area lead, in whole dollars. null = leave it off. */
export type FeeOverride = { travel: number | null; accommodation: number | null };

const dollars = (cents: number | null) => (cents && cents > 0 ? Math.round(cents / 100) : null);

/**
 * Travel is free within primary coverage. Past it: the vendor's fixed travel fee, plus the
 * accommodation fee when the wedding is past its own threshold. The vendor can change or remove
 * either on a given estimate (override). Prices are whole dollars, like every estimate line.
 */
export function travelLines(
  ctx: Pick<VendorCtx, "outOfArea" | "distanceMiles" | "serviceArea">,
  override?: FeeOverride
): { label: string; amount: number }[] {
  const a = ctx.serviceArea;
  const travel = override
    ? override.travel
    : ctx.outOfArea
      ? dollars(a.travelFeeCents)
      : null;
  const accommodation = override
    ? override.accommodation
    : ctx.outOfArea && ctx.distanceMiles != null && ctx.distanceMiles > a.accommodationAfterMiles
      ? dollars(a.accommodationFeeCents)
      : null;
  return [
    ...(travel && travel > 0 ? [{ label: TRAVEL_FEE_LABEL, amount: Math.round(travel) }] : []),
    ...(accommodation && accommodation > 0 ? [{ label: ACCOMMODATION_LABEL, amount: Math.round(accommodation) }] : []),
  ];
}

export function priceQuote(d: Decision, ctx: VendorCtx, fees?: FeeOverride) {
  if (d.responseType !== "quote" || !d.quote) return null;
  const pkg = ctx.packages.find((p) => p.id === d.quote!.packageId);
  if (!pkg) return null;
  const lines = [{ label: `${pkg.name} package`, amount: pkg.price }];
  // Add-ons at the vendor's listed price; unknown ids are left out (the gate flags them).
  for (const id of d.quote.addOnIds) {
    const addOn = ctx.addOns.find((a) => a.id === id);
    if (addOn) lines.push({ label: addOn.name, amount: addOn.price });
  }
  // The discount applies to the package only, never to add-ons.
  const discount = Math.round(pkg.price * (d.quote.discountPercent / 100));
  if (discount > 0)
    lines.push({ label: `${d.quote.discountPercent}% off`, amount: -discount });
  lines.push(...travelLines(ctx, fees));
  return {
    packageId: pkg.id,
    lines,
    total: lines.reduce((s, l) => s + l.amount, 0),
  };
}
export type Priced = NonNullable<ReturnType<typeof priceQuote>>;
