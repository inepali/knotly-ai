// src/lib/autonomy.ts — when a vendor may let the assistant send on its own (ai-launch-plan-spec.md).
//   AUTONOMY_LOCK_UNTIL (ISO date, env): until then every assistant only drafts (launch period).
//   After that, raising the level above Shadow needs AUTONOMY_MIN_APPROVED_DRAFTS approved drafts.
export const AUTONOMY_MIN_APPROVED_DRAFTS = 10;

export function draftOnlyUntil(env: Record<string, string | undefined> = process.env): Date | null {
  const raw = env.AUTONOMY_LOCK_UNTIL?.trim();
  if (!raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** True while the launch lock is on: the gate treats every vendor as level 0 (drafts only). */
export function draftOnlyNow(now = new Date(), env: Record<string, string | undefined> = process.env) {
  const until = draftOnlyUntil(env);
  return !!until && now < until;
}

/** Why the vendor can't pick a level above Shadow yet, or null when they can. */
export function autonomyLockReason(
  approvedDrafts: number,
  now = new Date(),
  env: Record<string, string | undefined> = process.env
): string | null {
  const until = draftOnlyUntil(env);
  if (until && now < until) {
    const day = until.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "America/New_York" });
    return `While Knotly launches, every assistant drafts replies for your approval until ${day}.`;
  }
  const left = AUTONOMY_MIN_APPROVED_DRAFTS - approvedDrafts;
  if (left > 0)
    return `Approve ${left} more draft${left === 1 ? "" : "s"} in Leads to let your assistant send on its own.`;
  return null;
}
