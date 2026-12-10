// src/lib/lead-fee.ts — money formatting shared by server and client code. Prices themselves come
// from Admin → Pricing (pricing_config, addon_catalog); never hard-code an amount in copy.

/** 199 → "$1.99", 2000 → "$20". */
export const usd = (cents: number) => (cents % 100 ? `$${(cents / 100).toFixed(2)}` : `$${cents / 100}`);

/** "the $1.99 lead fee", or "the lead fee" when the amount isn't known. */
export const leadFeeText = (cents: number | null | undefined) => (typeof cents === "number" ? `the ${usd(cents)} lead fee` : "the lead fee");
