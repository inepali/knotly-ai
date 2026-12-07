// src/lib/checklist.ts — Tasks & Checklist helpers with no database access (tasks-checklist-spec.md).
// Grouping by timeframe, links into Knotly, progress. The database seeds, re-dates and auto-completes.
import { listingNoun, listingPath } from "@/lib/listing";

export type Subtask = { id: string; title: string; done: boolean };
export type ChecklistTask = {
  id: string;
  title: string;
  dueDate: string | null; // YYYY-MM-DD
  status: "open" | "done" | "hidden";
  category: string | null;
  templateId: number | null;
  templateHref: string | null;
  notes: string | null;
  assigneeId: string | null; // a couple member (owner/partner)
  assigneeGuestId: string | null; // or someone from the Guest List
  snoozedUntil: string | null;
  monthsBefore: number | null;
  subtasks: Subtask[];
};
export type Member = { id: string; name: string; isMe: boolean };
/** Someone on the Guest List a task can be handed to (maid of honor, a parent…). */
export type Helper = { id: string; name: string; household: string; isChild: boolean };

/** One value for "who does this": "m:<member id>", "g:<guest id>" or "" (anyone). */
export type AssigneeKey = "" | `m:${string}` | `g:${string}`;
export const assigneeKey = (t: Pick<ChecklistTask, "assigneeId" | "assigneeGuestId">): AssigneeKey =>
  t.assigneeId ? `m:${t.assigneeId}` : t.assigneeGuestId ? `g:${t.assigneeGuestId}` : "";
export function parseAssignee(key: string | null | undefined): { assigneeId: string | null; assigneeGuestId: string | null } {
  const m = /^([mg]):(.+)$/.exec(key ?? "");
  if (!m) return { assigneeId: null, assigneeGuestId: null };
  return m[1] === "m" ? { assigneeId: m[2], assigneeGuestId: null } : { assigneeId: null, assigneeGuestId: m[2] };
}

/** Filter by person: "everyone", "unassigned", "guests" (any guest), or one AssigneeKey. */
export type WhoFilter = "everyone" | "unassigned" | "guests" | AssigneeKey;
export function matchesWho(t: Pick<ChecklistTask, "assigneeId" | "assigneeGuestId">, who: WhoFilter): boolean {
  if (who === "everyone") return true;
  if (who === "unassigned") return !t.assigneeId && !t.assigneeGuestId;
  if (who === "guests") return !!t.assigneeGuestId;
  return assigneeKey(t) === who;
}

export const guestName = (first: string, last: string) => `${first} ${last}`.trim();

export const TIMEFRAMES = [
  { key: "12+", label: "12+ months before" },
  { key: "9-12", label: "9–12 months before" },
  { key: "6-9", label: "6–9 months before" },
  { key: "3-6", label: "3–6 months before" },
  { key: "1-3", label: "1–3 months before" },
  { key: "month", label: "The last month" },
  { key: "week", label: "Wedding week" },
  { key: "after", label: "After the wedding" },
  { key: "undated", label: "No date yet" },
] as const;
export type Timeframe = (typeof TIMEFRAMES)[number]["key"];

const DAY = 86_400_000;
const MONTH_DAYS = 30.4375;
const toDay = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));

/** Months between a task and the wedding: the starter task's own number, else from its due date. */
export function monthsBefore(task: Pick<ChecklistTask, "monthsBefore" | "dueDate">, weddingDate: string | null): number | null {
  if (task.monthsBefore !== null) return task.monthsBefore;
  if (!weddingDate || !task.dueDate) return null;
  return (toDay(weddingDate) - toDay(task.dueDate)) / DAY / MONTH_DAYS;
}

export function timeframeFor(task: Pick<ChecklistTask, "monthsBefore" | "dueDate">, weddingDate: string | null): Timeframe {
  const m = monthsBefore(task, weddingDate);
  if (m === null) return "undated";
  if (m < 0) return "after";
  if (m <= 0.25) return "week";
  if (m <= 1) return "month";
  if (m < 3) return "1-3";
  if (m < 6) return "3-6";
  if (m < 9) return "6-9";
  if (m < 12) return "9-12";
  return "12+";
}

/** Tasks in timeframe order, then by due date and title. Empty groups left out. */
export function groupTasks<T extends ChecklistTask>(tasks: T[], weddingDate: string | null) {
  const order = (t: T) => `${t.dueDate ?? "9999-99-99"} ${t.title.toLowerCase()}`;
  return TIMEFRAMES.map((f) => ({
    ...f,
    tasks: tasks.filter((t) => timeframeFor(t, weddingDate) === f.key).sort((a, b) => order(a).localeCompare(order(b))),
  })).filter((g) => g.tasks.length);
}

export const isOverdue = (t: Pick<ChecklistTask, "status" | "dueDate">, today: string) =>
  t.status === "open" && !!t.dueDate && t.dueDate < today;

export const isSnoozed = (t: Pick<ChecklistTask, "snoozedUntil">, today: string) => !!t.snoozedUntil && t.snoozedUntil > today;

export function progress(tasks: Pick<ChecklistTask, "status">[]) {
  const counted = tasks.filter((t) => t.status !== "hidden");
  const done = counted.filter((t) => t.status === "done").length;
  return { done, total: counted.length, percent: counted.length ? Math.round((done / counted.length) * 100) : 0 };
}

const PAGE_LABELS: Record<string, string> = {
  "/client/dashboard/budget": "Open Budget",
  "/client/dashboard/guests": "Open Guest List",
  "/client/dashboard/our-wedding": "Open Our Wedding",
  "/client/dashboard/website": "Open Website",
  "/client/dashboard/invitations": "Open Invitations",
  "/client/dashboard/registry": "Open Registry",
  "/client/dashboard/timeline": "Open Timeline",
  "/client/dashboard/rsvp": "Open RSVP",
  "/client/dashboard/seating": "Open Seating",
  "/client/dashboard/thank-you": "Open Thank-Yous",
  "/client/dashboard/reviews": "Open Reviews",
  "/inbox": "Open Messages",
};

/** Where a task leads in Knotly: its page, or for "Book a…" the vendors of that type near the wedding. */
export function taskLink(
  task: Pick<ChecklistTask, "templateHref" | "category" | "templateId">,
  metro: string | null
): { href: string; label: string } | null {
  if (task.templateHref && PAGE_LABELS[task.templateHref]) return { href: task.templateHref, label: PAGE_LABELS[task.templateHref] };
  if (task.category && task.templateId !== null)
    return { href: metro ? listingPath(metro, task.category) : "/wedding-vendors", label: `Find ${listingNoun(task.category).replace(/^Wedding /, "").toLowerCase()}` };
  return null;
}

/** YYYY-MM-DD n days after `from`. */
export function addDays(from: string, n: number) {
  return new Date(toDay(from) + n * DAY).toISOString().slice(0, 10);
}

/** "Mar 4" (or "Mar 4, 2028" outside the current year). */
export function shortDate(s: string, thisYear = new Date().getUTCFullYear()) {
  const d = new Date(toDay(s));
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(d.getUTCFullYear() !== thisYear ? { year: "numeric" } : {}) });
}
