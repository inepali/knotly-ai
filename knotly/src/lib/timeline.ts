// src/lib/timeline.ts — Wedding-Day Timeline (add-on): pure helpers for times, the starter
// template, shifting and overlap warnings. Spec: wedding-day-timeline-spec.md.

export type Visibility = "everyone" | "party" | "couple";

export type TimelineItem = {
  id: string;
  starts_at: string; // "HH:MM" or "HH:MM:SS"
  duration_min: number | null;
  title: string;
  location: string | null;
  notes: string | null;
  visibility: Visibility;
  sort: number;
  contact_ids: string[];
};

export type TimelineContact = {
  id: string;
  vendor_id: string | null;
  name: string;
  role: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  arrival_time: string | null;
  notes: string | null;
  sort: number;
};

/** What the share link and the vendor card get (no couple-only items, no contact notes). */
export type SharedTimeline = {
  partner_names: string | null;
  wedding_date: string | null;
  venue: string | null;
  updated_at: string | null;
  events: {
    id: string;
    starts_at: string;
    duration_min: number | null;
    title: string;
    location: string | null;
    notes: string | null;
    visibility: Visibility;
    who: string[];
    mine: boolean;
  }[];
  contacts: {
    name: string;
    role: string | null;
    contact_name: string | null;
    phone: string | null;
    email: string | null;
    arrival_time: string | null;
    mine: boolean;
  }[];
};

export const VISIBILITY: Record<Visibility, string> = {
  everyone: "Everyone",
  party: "Wedding party",
  couple: "Couple only",
};

const DAY = 24 * 60;

/** "15:30" / "15:30:00" → 930. null for anything else. */
export function toMinutes(t: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(t ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** 930 → "15:30" (wraps past midnight). */
export function fromMinutes(n: number): string {
  const v = ((Math.round(n) % DAY) + DAY) % DAY;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
}

/** "15:30" → "3:30 PM". */
export function formatTime(t: string | null | undefined): string {
  const n = toMinutes(t);
  if (n == null) return "";
  const h = Math.floor(n / 60);
  const m = n % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function endTime(item: Pick<TimelineItem, "starts_at" | "duration_min">): string | null {
  const s = toMinutes(item.starts_at);
  return s == null || !item.duration_min ? null : fromMinutes(s + item.duration_min);
}

export function formatRange(item: Pick<TimelineItem, "starts_at" | "duration_min">): string {
  const end = endTime(item);
  return end ? `${formatTime(item.starts_at)} – ${formatTime(end)}` : formatTime(item.starts_at);
}

export function sortItems<T extends Pick<TimelineItem, "starts_at" | "sort">>(items: T[]): T[] {
  return [...items].sort((a, b) => (toMinutes(a.starts_at) ?? 0) - (toMinutes(b.starts_at) ?? 0) || a.sort - b.sort);
}

/** Ids of items whose time range overlaps another item's (items without a duration never overlap). */
export function overlapping(items: Pick<TimelineItem, "id" | "starts_at" | "duration_min">[]): Set<string> {
  const ranges = items
    .map((i) => ({ id: i.id, s: toMinutes(i.starts_at), d: i.duration_min ?? 0 }))
    .filter((r): r is { id: string; s: number; d: number } => r.s != null && r.d > 0)
    .sort((a, b) => a.s - b.s);
  const out = new Set<string>();
  for (let i = 0; i < ranges.length; i++)
    for (let j = i + 1; j < ranges.length && ranges[j].s < ranges[i].s + ranges[i].d; j++) {
      out.add(ranges[i].id);
      out.add(ranges[j].id);
    }
  return out;
}

/** Move every item that starts at or after `from` by `delta` minutes (the "shift following items" box). */
export function shiftFrom<T extends Pick<TimelineItem, "id" | "starts_at">>(items: T[], from: string, delta: number, except?: string) {
  const f = toMinutes(from);
  if (f == null || !delta) return [];
  return items
    .filter((i) => i.id !== except && (toMinutes(i.starts_at) ?? -1) >= f)
    .map((i) => ({ id: i.id, starts_at: fromMinutes(toMinutes(i.starts_at)! + delta) }));
}

/**
 * The starter day, built around the ceremony time. Offsets are minutes from the ceremony start.
 * Couples edit everything afterwards; this is a reasonable first draft, not a rule.
 */
export const TEMPLATE: { offset: number; duration: number; title: string; visibility: Visibility; location?: "venue" }[] = [
  { offset: -300, duration: 180, title: "Hair & makeup", visibility: "party" },
  { offset: -210, duration: 0, title: "Photographer & videographer arrive", visibility: "everyone" },
  { offset: -180, duration: 60, title: "Getting-ready photos & details", visibility: "everyone" },
  { offset: -120, duration: 20, title: "First look", visibility: "everyone" },
  { offset: -95, duration: 45, title: "Wedding party photos", visibility: "everyone" },
  { offset: -30, duration: 30, title: "Guests arrive", visibility: "everyone", location: "venue" },
  { offset: 0, duration: 30, title: "Ceremony", visibility: "everyone", location: "venue" },
  { offset: 30, duration: 60, title: "Cocktail hour", visibility: "everyone" },
  { offset: 35, duration: 30, title: "Family photos", visibility: "everyone" },
  { offset: 90, duration: 10, title: "Grand entrance", visibility: "everyone" },
  { offset: 100, duration: 60, title: "Dinner", visibility: "everyone" },
  { offset: 145, duration: 15, title: "Toasts", visibility: "everyone" },
  { offset: 160, duration: 5, title: "First dance", visibility: "everyone" },
  { offset: 165, duration: 10, title: "Parent dances", visibility: "everyone" },
  { offset: 175, duration: 10, title: "Cake cutting", visibility: "everyone" },
  { offset: 185, duration: 130, title: "Open dancing", visibility: "everyone" },
  { offset: 315, duration: 15, title: "Last dance & send-off", visibility: "everyone" },
  { offset: 330, duration: 60, title: "Vendor load-out", visibility: "party" },
];

export function templateItems(ceremony: string, venue: string | null) {
  const c = toMinutes(ceremony);
  if (c == null) return [];
  return TEMPLATE.map((t, i) => ({
    starts_at: fromMinutes(c + t.offset),
    duration_min: t.duration || null,
    title: t.title,
    location: t.location === "venue" ? venue : null,
    notes: null,
    visibility: t.visibility,
    sort: i,
  }));
}

/** "Updated 2 hours ago" style stamp for vendors. */
export function updatedLabel(iso: string | null, now = new Date()): string | null {
  if (!iso) return null;
  const mins = Math.round((now.getTime() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "Updated just now";
  if (mins < 60) return `Updated ${mins} min ago`;
  if (mins < 48 * 60) return `Updated ${Math.round(mins / 60)} h ago`;
  return `Updated ${new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

export function weddingDateLabel(d: string | null): string | null {
  if (!d) return null;
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}
