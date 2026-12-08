// src/lib/admin/onboarding.ts — the vendor onboarding funnel for the admin home
// (admin-dashboard-spec.md §5). Pure: the page loads rows from admin_vendor_facts() and events from
// vendor_onboarding_events, and everything here is computed from them. Steps 3–9 come from
// src/lib/readiness.ts, so the funnel and the vendor's readiness card always agree.
import { readinessItems, readinessPercent, type ReadinessFacts, type ReadinessItem } from "@/lib/readiness";
import { daysBetween, etDayKey, median, type DateRange } from "./time";

/** One row of admin_vendor_facts(). */
export type VendorFactsRow = {
  vendor_id: string;
  email: string | null;
  full_name: string | null;
  signed_up_at: string | null;
  last_sign_in_at: string | null;
  provider: string | null;
  has_vendor_row: boolean;
  business_name: string | null;
  category: string | null;
  metro_slug: string | null;
  home_city_label: string | null;
  bio_length: number;
  has_avatar: boolean;
  home_city_set: boolean;
  packages: number;
  portfolio_images: number;
  knowledge_ready: number;
  faqs: number;
  agent_named: boolean;
  contact_verified: boolean;
  in_launch_area: boolean;
  is_test: boolean;
  published: boolean;
  call_status: string;
  call_booked_at: string | null;
  call_done_at: string | null;
  identity_status: string;
  submitted_at: string | null;
  has_client_review: boolean;
  verified_at: string | null;
  referral_code: string | null;
  referrer_name: string | null;
  held_leads: number;
  no_shows: number;
  nudges: number;
  last_nudge_at: string | null;
  wallet_cents: number;
};

export type OnboardingEvent = { vendor_id: string; step: string; at: string; source: "record" | "sync" | "backfill" };

export type StepKey =
  | "signed_up"
  | "contact"
  | "profile"
  | "area"
  | "packages"
  | "portfolio"
  | "knowledge"
  | "agent"
  | "activated"
  | "verification_started"
  | "call_done"
  | "client_review"
  | "identity_approved"
  | "verified";

export const STEPS: { key: StepKey; label: string; short: string }[] = [
  { key: "signed_up", label: "Signed up", short: "Signed up" },
  { key: "contact", label: "Email verified", short: "Email" },
  { key: "profile", label: "Business profile done", short: "Profile" },
  { key: "area", label: "Service area saved", short: "Area" },
  { key: "packages", label: "First package", short: "Package" },
  { key: "portfolio", label: "Portfolio (6+ photos)", short: "Portfolio" },
  { key: "knowledge", label: "Knowledge base ready", short: "Knowledge" },
  { key: "agent", label: "Assistant named", short: "Agent" },
  { key: "activated", label: "Activated (100% ready)", short: "Activated" },
  { key: "verification_started", label: "Verification started", short: "Started" },
  { key: "call_done", label: "Owner call done", short: "Call" },
  { key: "client_review", label: "Client review received", short: "Review" },
  { key: "identity_approved", label: "Business identity approved", short: "Identity" },
  { key: "verified", label: "Verified", short: "Verified" },
];

export const STUCK_DAYS = 7;

export function toReadinessFacts(r: VendorFactsRow): ReadinessFacts {
  return {
    businessName: r.business_name,
    category: r.category,
    metro: r.metro_slug,
    // The SQL returns the trimmed length; readiness.ts only checks the length.
    bio: r.bio_length > 0 ? "x".repeat(r.bio_length) : null,
    hasAvatar: r.has_avatar,
    homeCitySet: r.home_city_set,
    packages: r.packages,
    portfolioImages: r.portfolio_images,
    knowledgeReady: r.knowledge_ready,
    faqs: r.faqs,
    agentNamed: r.agent_named,
    contactVerified: r.contact_verified,
    verificationStarted: !!r.verified_at || r.call_status !== "not_started" || !!r.submitted_at,
    outsideLaunchArea: !r.in_launch_area && !r.verified_at,
  };
}

export type VendorProgress = {
  row: VendorFactsRow;
  items: ReadinessItem[];
  readiness: number;
  activated: boolean;
  done: Record<StepKey, boolean>;
  /** First unfinished readiness item, for "Next step". */
  nextStep: ReadinessItem | null;
  /** First unfinished funnel step (the one they're stuck at). */
  currentStep: StepKey | null;
  verificationDone: number; // 0–3
};

export function progressOf(row: VendorFactsRow): VendorProgress {
  const items = readinessItems(toReadinessFacts(row));
  const readiness = readinessPercent(items);
  const item = (k: string) => items.find((i) => i.key === k)?.done ?? false;
  const done: Record<StepKey, boolean> = {
    signed_up: true,
    contact: item("contact"),
    profile: item("profile"),
    area: item("area"),
    packages: item("packages"),
    portfolio: item("portfolio"),
    knowledge: item("knowledge"),
    agent: item("agent"),
    activated: readiness >= 100,
    verification_started: item("verified"),
    call_done: row.call_status === "done",
    client_review: row.has_client_review,
    identity_approved: row.identity_status === "approved",
    verified: !!row.verified_at,
  };
  const currentStep = STEPS.find((s) => !done[s.key])?.key ?? null;
  return {
    row,
    items,
    readiness,
    activated: done.activated,
    done,
    nextStep: items.find((i) => !i.done) ?? null,
    currentStep,
    verificationDone: [done.call_done, done.client_review, done.identity_approved].filter(Boolean).length,
  };
}

/** Steps done now that have no event yet: the app records them (admin_record_onboarding_steps). */
export function newSteps(progress: VendorProgress[], events: OnboardingEvent[]) {
  const have = new Set(events.map((e) => `${e.vendor_id}:${e.step}`));
  const exact: Partial<Record<StepKey, (r: VendorFactsRow) => string | null>> = {
    signed_up: (r) => r.signed_up_at,
    verification_started: (r) => minIso(r.call_booked_at, r.submitted_at, r.call_done_at),
    call_done: (r) => r.call_done_at,
    verified: (r) => r.verified_at,
  };
  const out: { vendor_id: string; step: StepKey; at?: string }[] = [];
  for (const p of progress)
    for (const s of STEPS) {
      if (!p.done[s.key] || have.has(`${p.row.vendor_id}:${s.key}`)) continue;
      const at = exact[s.key]?.(p.row);
      out.push(at ? { vendor_id: p.row.vendor_id, step: s.key, at } : { vendor_id: p.row.vendor_id, step: s.key });
    }
  return out;
}

function minIso(...xs: (string | null)[]) {
  const v = xs.filter((x): x is string => !!x).sort();
  return v[0] ?? null;
}

export const inRange = (iso: string | null, r: { from: Date; to: Date }) => {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= r.from.getTime() && t < r.to.getTime();
};

export type FunnelStep = {
  key: StepKey;
  label: string;
  count: number;
  pctOfSignups: number | null;
  pctOfPrev: number | null;
  medianDaysFromPrev: number | null;
  stuck: string[]; // vendor ids
};

/**
 * The funnel for vendors who signed up in the range. A vendor is stuck at a step when they did the
 * step before it more than STUCK_DAYS ago (or signed up that long ago, for the first steps) and not
 * this one. Median days use only events with a known time (not 'backfill').
 */
export function funnel(progress: VendorProgress[], events: OnboardingEvent[], range: DateRange, now = new Date()): FunnelStep[] {
  const cohort = progress.filter((p) => inRange(p.row.signed_up_at, range));
  const ev = indexEvents(events);
  const total = cohort.length;
  return STEPS.map((s, i) => {
    const doneHere = cohort.filter((p) => p.done[s.key]);
    const prev = i > 0 ? STEPS[i - 1].key : null;
    const prevCount = prev ? cohort.filter((p) => p.done[prev]).length : total;
    const durations: number[] = [];
    const stuck: string[] = [];
    for (const p of cohort) {
      const id = p.row.vendor_id;
      const prevAt = prev ? stepTime(ev, id, prev, p.row) : p.row.signed_up_at;
      if (p.done[s.key]) {
        const here = ev.get(`${id}:${s.key}`);
        const before = prev ? ev.get(`${id}:${prev}`) : ev.get(`${id}:signed_up`);
        if (here && before && here.source !== "backfill" && before.source !== "backfill") {
          const d = daysBetween(new Date(before.at), new Date(here.at));
          if (d >= 0) durations.push(d);
        }
      } else if ((!prev || p.done[prev]) && prevAt && daysBetween(new Date(prevAt), now) > STUCK_DAYS) {
        stuck.push(id);
      }
    }
    const m = median(durations);
    return {
      key: s.key,
      label: s.label,
      count: doneHere.length,
      pctOfSignups: total ? doneHere.length / total : null,
      pctOfPrev: i === 0 ? null : prevCount ? doneHere.length / prevCount : null,
      medianDaysFromPrev: i === 0 || m === null ? null : Math.round(m * 10) / 10,
      stuck,
    };
  });
}

function indexEvents(events: OnboardingEvent[]) {
  const m = new Map<string, OnboardingEvent>();
  for (const e of events) m.set(`${e.vendor_id}:${e.step}`, e);
  return m;
}

/** When a step was done: its event, else signup time for "signed_up". */
function stepTime(ev: Map<string, OnboardingEvent>, id: string, step: StepKey, row: VendorFactsRow) {
  if (step === "signed_up") return row.signed_up_at;
  // No event yet (done before tracking, or not recorded): they've been there since at least sign-up.
  return ev.get(`${id}:${step}`)?.at ?? row.signed_up_at;
}

/** Signed up over a week ago, not Activated, and quiet for 5 days. Red after two weeks. */
export function stuckVendors(progress: VendorProgress[], now = new Date()) {
  return progress
    .filter((p) => {
      if (p.activated || !p.row.signed_up_at) return false;
      const age = daysBetween(new Date(p.row.signed_up_at), now);
      const quiet = p.row.last_sign_in_at ? daysBetween(new Date(p.row.last_sign_in_at), now) : age;
      return age > STUCK_DAYS && quiet > 5;
    })
    .sort((a, b) => (a.row.signed_up_at ?? "").localeCompare(b.row.signed_up_at ?? ""));
}

export type SignupSource = "referral" | "google" | "direct";
export const sourceOf = (r: VendorFactsRow): SignupSource =>
  r.referral_code ? "referral" : r.provider === "google" ? "google" : "direct";

/** Sign-ups per day (or week when the range is over 60 days), split by source; plus cumulative verified. */
export function signupSeries(progress: VendorProgress[], range: DateRange) {
  const weekly = range.days > 60;
  const buckets: { key: string; referral: number; google: number; direct: number; verified: number }[] = [];
  const index = new Map<string, number>();
  for (let t = range.from.getTime(); t < range.to.getTime(); t += 86_400_000) {
    const day = etDayKey(new Date(t + 3_600_000 * 6)); // midday-ish, safe across DST
    const key = weekly ? weekKey(day) : day;
    if (!index.has(key)) {
      index.set(key, buckets.length);
      buckets.push({ key, referral: 0, google: 0, direct: 0, verified: 0 });
    }
  }
  for (const p of progress) {
    if (inRange(p.row.signed_up_at, range)) {
      const k = bucketOf(p.row.signed_up_at!, weekly);
      const i = index.get(k);
      if (i !== undefined) buckets[i][sourceOf(p.row)]++;
    }
  }
  // Cumulative verified (all time) at the end of each bucket.
  const verifiedTimes = progress.map((p) => p.row.verified_at).filter((x): x is string => !!x).sort();
  for (const b of buckets) {
    const endKey = b.key;
    b.verified = verifiedTimes.filter((t) => bucketOf(t, weekly) <= endKey).length;
  }
  return { weekly, buckets };
}

function bucketOf(iso: string, weekly: boolean) {
  const d = etDayKey(new Date(iso));
  return weekly ? weekKey(d) : d;
}

/** Monday of the day's week, as a day key. */
export function weekKey(dayKey: string) {
  const [y, m, d] = dayKey.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  const dow = (t.getUTCDay() + 6) % 7; // Monday = 0
  t.setUTCDate(t.getUTCDate() - dow);
  return t.toISOString().slice(0, 10);
}

/** Sign-up weeks as rows; share Activated / Verified within 1, 2, 4 and 8 weeks. */
export function cohorts(progress: VendorProgress[], events: OnboardingEvent[], now = new Date()) {
  const ev = indexEvents(events);
  const weeks = new Map<string, VendorProgress[]>();
  for (const p of progress) {
    if (!p.row.signed_up_at) continue;
    const k = weekKey(etDayKey(new Date(p.row.signed_up_at)));
    weeks.set(k, [...(weeks.get(k) ?? []), p]);
  }
  const marks = [1, 2, 4, 8];
  return [...weeks.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 12)
    .map(([week, ps]) => {
      const cell = (step: "activated" | "verified", w: number) => {
        const ageOk = ps.filter((p) => daysBetween(new Date(p.row.signed_up_at!), now) >= w * 7);
        if (!ageOk.length) return null; // too early to tell
        const hit = ageOk.filter((p) => {
          const e = ev.get(`${p.row.vendor_id}:${step}`);
          if (!e || e.source === "backfill") return p.done[step]; // done, time unknown: count it
          return daysBetween(new Date(p.row.signed_up_at!), new Date(e.at)) <= w * 7;
        }).length;
        return hit / ageOk.length;
      };
      return {
        week,
        size: ps.length,
        activated: marks.map((w) => cell("activated", w)),
        verified: marks.map((w) => cell("verified", w)),
      };
    });
}

export function kpis(progress: VendorProgress[], events: OnboardingEvent[], r: { from: Date; to: Date }) {
  const ev = indexEvents(events);
  const signups = progress.filter((p) => inRange(p.row.signed_up_at, r));
  const at = (p: VendorProgress, step: StepKey) => ev.get(`${p.row.vendor_id}:${step}`);
  const activatedIn = progress.filter((p) => p.activated && inRange(at(p, "activated")?.at ?? null, r));
  const verifiedIn = progress.filter((p) => inRange(p.row.verified_at, r));
  const daysTo = (ps: VendorProgress[], step: StepKey) =>
    median(
      ps
        .map((p) => {
          const e = at(p, step);
          if (!e || e.source === "backfill" || !p.row.signed_up_at) return null;
          return daysBetween(new Date(p.row.signed_up_at), new Date(e.at));
        })
        .filter((x): x is number => x !== null && x >= 0)
    );
  return {
    signups: signups.length,
    contactVerified: signups.filter((p) => p.done.contact).length,
    activated: activatedIn.length,
    verified: verifiedIn.length,
    activationRate: signups.length ? signups.filter((p) => p.activated).length / signups.length : null,
    cohortActivated: signups.filter((p) => p.activated).length,
    daysToActivated: daysTo(activatedIn, "activated"),
    daysToVerified: daysTo(verifiedIn, "verified"),
  };
}

/** "40% · 2 of 5" — small numbers need the counts next to the share. */
export function pctLabel(part: number, whole: number) {
  if (!whole) return "—";
  return `${Math.round((part / whole) * 100)}% · ${part} of ${whole}`;
}

/** Change vs the previous period; hidden when the previous value is under 5 (too noisy). */
export function delta(now: number, prev: number): { text: string; dir: "up" | "down" | "flat" } | null {
  if (prev < 5) return null;
  const d = now - prev;
  if (d === 0) return { text: "same as before", dir: "flat" };
  return { text: `${d > 0 ? "+" : ""}${d} vs previous`, dir: d > 0 ? "up" : "down" };
}
