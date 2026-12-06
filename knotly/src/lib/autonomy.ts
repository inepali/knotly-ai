// src/lib/autonomy.ts — when a vendor may let the assistant send on its own (ai-launch-plan-spec.md,
// phased-launch-spec.md D11).
//   draft_only_until (vendor_agent_settings, per vendor): 14 days after the vendor signed up. Until
//   then their assistant only drafts. There's no platform-wide launch date any more.
//   After that, raising the level above Shadow needs AUTONOMY_MIN_APPROVED_DRAFTS approved drafts.
export const AUTONOMY_MIN_APPROVED_DRAFTS = 10;

/** The vendor's draft-only end date, or null when unknown / unparseable. */
export function draftOnlyUntil(until: string | Date | null | undefined): Date | null {
  if (!until) return null;
  const d = until instanceof Date ? until : new Date(until);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** True during the vendor's first days: the gate treats them as level 0 (drafts only). */
export function draftOnlyNow(until: string | Date | null | undefined, now = new Date()) {
  const d = draftOnlyUntil(until);
  return !!d && now < d;
}

/** Why the vendor can't pick a level above Shadow yet, or null when they can. */
export function autonomyLockReason(
  approvedDrafts: number,
  until: string | Date | null | undefined,
  now = new Date()
): string | null {
  const d = draftOnlyUntil(until);
  if (d && now < d) {
    const day = d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/New_York" });
    return `For your first two weeks on Knotly, your assistant drafts replies for your approval. Auto-send unlocks on ${day}.`;
  }
  const left = AUTONOMY_MIN_APPROVED_DRAFTS - approvedDrafts;
  if (left > 0)
    return `Approve ${left} more draft${left === 1 ? "" : "s"} in Leads to let your assistant send on its own.`;
  return null;
}
