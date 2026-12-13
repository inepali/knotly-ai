// src/lib/admin/needs.ts — the "Needs you" cards on the admin home and in the daily digest
// (admin-dashboard-spec.md §2). Pure: built from admin_queue_counts() plus stuck vendors.
import type { QueueRow } from "./data";

export type NeedCard = {
  key: string;
  label: string;
  href: string;
  total: number;
  unassigned: number;
  mine: number;
  oldestAt: string | null;
  red: boolean;
  redWhen: string;
};

const META: Record<string, { label: string; href: string; redWhen: string }> = {
  calls_requested: { label: "Owner calls booked, time not entered", href: "/admin/meetings?view=requested", redWhen: "waiting over 2 days" },
  calls_no_host: { label: "Owner calls with no host", href: "/admin/meetings?view=upcoming&who=unassigned", redWhen: "call within 24 h" },
  calls_today: { label: "Owner calls today or overdue to mark", href: "/admin/meetings?view=today", redWhen: "an hour past the call" },
  documents: { label: "Business documents to review", href: "/admin/verifications", redWhen: "waiting over 2 days" },
  approvals: { label: "Owner approvals waiting", href: "/admin/approvals", redWhen: "waiting over 1 day" },
  held_leads: { label: "Held chat leads (out-of-area vendors)", href: "/admin/verifications", redWhen: "held over 3 days" },
  stuck_vendors: { label: "Stuck vendors", href: "/admin/vendors?filter=stuck", redWhen: "signed up over 2 weeks ago" },
  spam_reports: { label: "Spam-credit requests", href: "/admin/spam-reports", redWhen: "waiting over 2 days" },
  category_requests: { label: "Category change requests", href: "/admin/category-requests", redWhen: "waiting over 2 days" },
  founder_reviews: { label: "Founder reviews", href: "/admin/vendors?filter=founder_eligible", redWhen: "qualified over a week ago" },
};

type Extra = { item: string; total: number; unassigned: number; mine: number; oldestAt: string | null; red: boolean };

/** "Founder reviews" (founder-vendors-spec.md v2 §2): vendors with enough verified referrals. Not assignable. */
export function founderReviewsCard(r: { total: number; oldestAt: string | null }, now: Date): Extra {
  return {
    item: "founder_reviews",
    total: r.total,
    unassigned: r.total,
    mine: 0,
    oldestAt: r.oldestAt,
    red: !!r.oldestAt && now.getTime() - new Date(r.oldestAt).getTime() > 7 * 86_400_000,
  };
}

export function needCards(
  queue: QueueRow[],
  stuck: { total: number; unassigned: number; mine: number; oldestAt: string | null; red: boolean },
  extra: Extra[] = []
): NeedCard[] {
  const rows: (QueueRow | Extra)[] = [...queue, { item: "stuck_vendors", ...stuck }, ...extra];
  return rows
    .filter((r) => r.total > 0 && META[r.item])
    .map((r) => {
      const oldest = "oldest_at" in r ? r.oldest_at : (r as { oldestAt: string | null }).oldestAt;
      return {
        key: r.item,
        ...META[r.item],
        total: r.total,
        unassigned: r.unassigned,
        mine: r.mine,
        oldestAt: oldest,
        red: r.red,
      };
    })
    .sort((a, b) => Number(b.red) - Number(a.red) || (a.oldestAt ?? "").localeCompare(b.oldestAt ?? ""));
}
