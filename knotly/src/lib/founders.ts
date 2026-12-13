// src/lib/founders.ts — Founder Vendors (founder-vendors-spec.md). The first N real vendors (Admin →
// Pricing, default 100) get a Founder badge next to their name and a one-time bonus once enough of
// their referrals are onboarded. Spots, limit and bonus all come from the database.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./actions/result";

export type FounderSpots = { limit: number; taken: number; left: number };

/** Spots taken and left. Null when it can't be read (e.g. before the migration). */
export async function loadFounderSpots(sb: Sb): Promise<FounderSpots | null> {
  const { data, error } = await sb.rpc("founder_spots");
  if (error) return null;
  const r = (Array.isArray(data) ? data[0] : data) as { spot_limit?: number; taken?: number; spots_left?: number } | undefined;
  if (typeof r?.spot_limit !== "number") return null;
  return { limit: r.spot_limit, taken: r.taken ?? 0, left: r.spots_left ?? 0 };
}

/** Ids of every Founder Vendor, for the badge on listing cards. */
export async function loadFounderIds(sb: Sb): Promise<Set<string>> {
  try {
    const { data, error } = await sb.from("vendors").select("id").not("founder_at", "is", null);
    if (error) return new Set();
    return new Set(((data ?? []) as { id: string }[]).map((r) => r.id));
  } catch {
    return new Set(); // no badge is better than no listing
  }
}

export type FounderStatus = { isFounder: boolean; onboarded: number; needed: number; bonusCents: number; bonusPaidAt: string | null };

/** The signed-in vendor's own founder status (Refer a Friend). */
export async function loadMyFounderStatus(sb: Sb): Promise<FounderStatus | null> {
  const { data, error } = await sb.rpc("vendor_founder_status");
  if (error) return null;
  const r = (Array.isArray(data) ? data[0] : data) as
    | { is_founder: boolean; onboarded: number; needed: number; bonus_cents: number; bonus_paid_at: string | null }
    | undefined;
  if (!r) return null;
  return { isFounder: r.is_founder, onboarded: r.onboarded, needed: r.needed, bonusCents: r.bonus_cents, bonusPaidAt: r.bonus_paid_at };
}

// ---- Promo tokens ---------------------------------------------------------------------------------
// Admins can write {founder_spots_left} and {founder_limit} in a homepage promo; the home page fills
// them in, and hides the promo once no spots are left.

export const FOUNDER_TOKENS = ["{founder_spots_left}", "{founder_limit}"] as const;

export const usesFounderTokens = (...texts: (string | null | undefined)[]) =>
  texts.some((t) => !!t && FOUNDER_TOKENS.some((k) => t.includes(k)));

export function fillFounderTokens(text: string, spots: FounderSpots): string;
export function fillFounderTokens(text: string | null, spots: FounderSpots): string | null;
export function fillFounderTokens(text: string | null, spots: FounderSpots) {
  if (!text) return text;
  return text.replaceAll("{founder_spots_left}", String(spots.left)).replaceAll("{founder_limit}", String(spots.limit));
}

// ---- Admin settings (owner) -----------------------------------------------------------------------

export const FounderProgramInput = z.object({
  limit: z.number().int().min(0, "Can't be negative.").max(10_000, "Keep it at 10,000 or fewer."),
  bonusCents: z.number().int().min(0, "The bonus can't be negative.").max(100_000, "Keep the bonus at $1,000 or less."),
  bonusReferrals: z.number().int().min(1, "At least 1 referral.").max(50, "50 referrals at most."),
});
export type FounderProgramInput = z.input<typeof FounderProgramInput>;

export type FounderProgram = FounderProgramInput & { taken: number };

export async function loadFounderProgram(sb: Sb): Promise<FounderProgram | null> {
  const { data, error } = await sb.from("pricing_config").select("founder_limit, founder_bonus_cents, founder_bonus_referrals").is("metro_slug", null).limit(1).maybeSingle();
  if (error || !data) return null;
  const spots = await loadFounderSpots(sb);
  const d = data as { founder_limit: number; founder_bonus_cents: number; founder_bonus_referrals: number };
  return { limit: d.founder_limit, bonusCents: d.founder_bonus_cents, bonusReferrals: d.founder_bonus_referrals, taken: spots?.taken ?? 0 };
}

/** Default pricing row only. A lower limit never takes a badge away from a vendor who has one. */
export async function saveFounderProgram(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(FounderProgramInput, input);
  if (!p.ok) return p;
  const { error } = await admin
    .from("pricing_config")
    .update({
      founder_limit: p.data.limit,
      founder_bonus_cents: p.data.bonusCents,
      founder_bonus_referrals: p.data.bonusReferrals,
      updated_at: new Date().toISOString(),
      updated_by: adminId,
    })
    .is("metro_slug", null);
  if (error) return fail(error.message);
  const { error: logError } = await admin.rpc("admin_log", {
    p_admin: adminId,
    p_action: "founder_program",
    p_target_type: "pricing",
    p_target_id: "default",
    p_reason: null,
    p_before: null,
    p_after: p.data,
    p_approved_by: null,
  });
  if (logError) console.error("[founders] admin_log", logError.message);
  return ok({ saved: true });
}
