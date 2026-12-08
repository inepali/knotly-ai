// src/lib/admin/time.ts — dates for the admin pages. Everything is bucketed in Eastern time
// (America/New_York), DST included, because the Knotly team works in Charlotte.

export const ADMIN_TZ = "America/New_York";
const DAY = 86_400_000;

const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: ADMIN_TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** "2026-12-08" for the Eastern-time day this instant falls on. */
export function etDayKey(d: Date): string {
  return keyFmt.format(d);
}

/** The instant Eastern-time midnight starts on this day ("2026-03-08" → 05:00Z, "2026-07-01" → 04:00Z). */
export function etMidnight(dayKey: string): Date {
  for (const offset of ["-05:00", "-04:00"]) {
    const d = new Date(`${dayKey}T00:00:00${offset}`);
    if (etDayKey(d) === dayKey && etHour(d) === 0) return d;
  }
  return new Date(`${dayKey}T05:00:00Z`);
}

function etHour(d: Date): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: ADMIN_TZ, hour: "numeric", hourCycle: "h23" }).format(d);
  return Number(h);
}

/** Add whole days to a day key (calendar days, so DST doesn't shift it). */
export function addDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

export type RangePreset = "today" | "7d" | "30d" | "90d" | "custom";
export type DateRange = {
  preset: RangePreset;
  fromKey: string; // first day, inclusive
  toKey: string; // last day, inclusive
  from: Date; // instant the first day starts
  to: Date; // instant after the last day ends
  prevFrom: Date; // the same number of days just before
  prevTo: Date;
  days: number;
  label: string;
};

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Read ?range=7d|30d|90d|today or ?from=YYYY-MM-DD&to=YYYY-MM-DD. Default: last 30 days. */
export function parseRange(sp: Record<string, string | string[] | undefined>, now = new Date()): DateRange {
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const today = etDayKey(now);
  let preset = (str("range") || "30d") as RangePreset;
  let fromKey: string;
  let toKey = today;
  if (DAY_KEY.test(str("from")) && DAY_KEY.test(str("to")) && str("from") <= str("to")) {
    preset = "custom";
    fromKey = str("from");
    toKey = str("to") > today ? today : str("to");
    if (fromKey > toKey) fromKey = toKey;
  } else {
    const n = preset === "today" ? 1 : preset === "7d" ? 7 : preset === "90d" ? 90 : 30;
    if (!["today", "7d", "30d", "90d"].includes(preset)) preset = "30d";
    fromKey = addDays(today, -(n - 1));
  }
  const from = etMidnight(fromKey);
  const to = etMidnight(addDays(toKey, 1));
  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY));
  const prevFrom = etMidnight(addDays(fromKey, -days));
  const label =
    preset === "today" ? "Today" : preset === "custom" ? `${fromKey} – ${toKey}` : `Last ${days} days`;
  return { preset, fromKey, toKey, from, to, prevFrom, prevTo: from, days, label };
}

export const daysBetween = (a: Date, b: Date) => (b.getTime() - a.getTime()) / DAY;

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** "3 h", "2 d", "just now" — for "oldest waiting" labels. */
export function ageLabel(since: Date | string | null, now = new Date()): string {
  if (!since) return "";
  const ms = now.getTime() - new Date(since).getTime();
  if (ms < 0) {
    const ahead = -ms;
    if (ahead < 3_600_000) return `in ${Math.max(1, Math.round(ahead / 60_000))} min`;
    if (ahead < DAY) return `in ${Math.round(ahead / 3_600_000)} h`;
    return `in ${Math.round(ahead / DAY)} d`;
  }
  if (ms < 60_000) return "just now";
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)} min`;
  if (ms < DAY) return `${Math.round(ms / 3_600_000)} h`;
  return `${Math.round(ms / DAY)} d`;
}

const fullFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: ADMIN_TZ,
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
/** "Dec 8, 2:30 PM" in Eastern time. */
export const etDateTime = (d: Date | string | null) => (d ? fullFmt.format(new Date(d)) : "");

/** Value for <input type="datetime-local"> in Eastern time, and back. */
export function toEtLocalInput(d: Date | string | null): string {
  if (!d) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ADMIN_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(d));
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}
export function fromEtLocalInput(v: string): Date | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const midnight = etMidnight(m[1]);
  // Hours after midnight on that ET day; on DST change days the wall clock skips or repeats an hour.
  const guess = new Date(midnight.getTime() + (Number(m[2]) * 60 + Number(m[3])) * 60_000);
  const off = (etHour(guess) - Number(m[2]) + 24) % 24;
  return off === 0 ? guess : new Date(guess.getTime() - (off > 12 ? off - 24 : off) * 3_600_000);
}
