// src/lib/category-lock.ts — pure helpers for the "What you do" lock (vendor-category-lock-spec.md).
// Client-safe: the Business form uses them; server work is in src/lib/actions/category-lock.ts.

/** The confirm dialog shows whenever a save would lock the category: first save, or after a release. */
export const needsCategoryConfirm = (locked: boolean, category: string) => !locked && !!category;

export type CategoryRequest = {
  id: string;
  from_category: string;
  to_category: string;
  status: "pending" | "released" | "declined" | "cancelled";
  admin_note: string | null;
  created_at: string;
  decided_at: string | null;
};

const DECISION_BANNER_DAYS = 14;

/** What the Business page shows about the category: the pending request, and a recent decision. */
export function categoryBanner(locked: boolean, latest: CategoryRequest | null, now = Date.now()) {
  if (!latest) return null;
  if (latest.status === "pending") return { kind: "pending" as const, request: latest };
  const recent = latest.decided_at && now - Date.parse(latest.decided_at) < DECISION_BANNER_DAYS * 86_400_000;
  if (latest.status === "released" && !locked) return { kind: "released" as const, request: latest };
  if (latest.status === "declined" && locked && recent) return { kind: "declined" as const, request: latest };
  return null;
}
