// Admin: every vendor account, with filters the home page links to (new, stuck, stuck at a step,
// activated, verified), search, follow-up owner and bulk nudges (admin-dashboard-spec.md §4–§5a).
import Link from "next/link";
import clsx from "clsx";
import { requireAdmin } from "@/lib/admin-session";
import { isPublicRelease } from "@/lib/release";
import { panelClasses, fieldSmClasses } from "@/components/ui/fields";
import { envLabel, loadAssignments, loadTeam, loadVendors } from "@/lib/admin/data";
import { STEPS, funnel, inRange, stuckVendors, type StepKey, type VendorProgress } from "@/lib/admin/onboarding";
import { ageLabel, etDateTime, parseRange } from "@/lib/admin/time";
import { Badge, FilterBar, ReadinessBar, money, parseFilters, withParams } from "@/components/admin/dashboard/Bits";
import Assignee from "@/components/admin/dashboard/Assignee";
import { BulkNudge } from "@/components/admin/dashboard/NudgeControls";
import { FounderIcon } from "@/components/listing/FounderBadge";
import { loadFounderFacts } from "@/lib/founders";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata = { title: "Vendors · Knotly admin" };
export const dynamic = "force-dynamic";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "new", label: "New in range" },
  { key: "stuck", label: "Stuck" },
  { key: "activated", label: "Activated" },
  { key: "verified", label: "Verified" },
  { key: "outside", label: "Outside NC/SC" },
  { key: "founder", label: "Founder" },
  { key: "founder_eligible", label: "Founder-eligible" },
] as const;
const FILTER_KEYS: string[] = FILTERS.map((x) => x.key);

export default async function VendorsPage(props: PageProps<"/admin/vendors">) {
  const me = await requireAdmin();
  const sp = await props.searchParams;
  const range = parseRange(sp);
  const f = parseFilters(sp, range);
  const filter = typeof sp.filter === "string" ? sp.filter : "all";
  const stepKey = typeof sp.step === "string" && STEPS.some((s) => s.key === sp.step) ? (sp.step as StepKey) : null;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const now = new Date();

  const [{ progress: all, events }, team, assignments, founders] = await Promise.all([
    loadVendors(me.userId),
    loadTeam(me.userId),
    loadAssignments(["followup"]),
    loadFounderFacts(supabaseAdmin, me.userId),
  ]);
  const followupOf = new Map(assignments.map((a) => [a.target_id, a.admin_id]));
  const options = team.map((t) => ({ id: t.id, name: t.full_name || t.email || "Admin", owner: t.admin_level === "owner" }));
  let list: VendorProgress[] = all.filter((p) => f.includeTest || !p.row.is_test);

  let title = "All vendors";
  if (filter === "new") {
    list = list.filter((p) => inRange(p.row.signed_up_at, range));
    title = `Signed up · ${range.label}`;
  } else if (filter === "stuck") {
    list = stuckVendors(list, now);
    title = "Stuck vendors (over a week, not Activated, quiet 5 days)";
  } else if (filter === "stuck_at" && stepKey) {
    const ids = new Set(funnel(list, events, range, now).find((s) => s.key === stepKey)?.stuck ?? []);
    list = list.filter((p) => ids.has(p.row.vendor_id));
    title = `Stuck at “${STEPS.find((s) => s.key === stepKey)?.label}” · signed up ${range.label.toLowerCase()}`;
  } else if (filter === "activated") {
    list = list.filter((p) => p.activated);
    title = "Activated (100% ready)";
  } else if (filter === "verified") {
    list = list.filter((p) => !!p.row.verified_at);
    title = "Verified";
  } else if (filter === "outside") {
    list = list.filter((p) => !p.row.in_launch_area);
    title = "Based outside NC/SC";
  } else if (filter === "founder") {
    list = list.filter((p) => !!founders.get(p.row.vendor_id)?.founderAt);
    title = "Founder Members";
  } else if (filter === "founder_eligible") {
    list = list
      .filter((p) => founders.get(p.row.vendor_id)?.eligible)
      .sort((a, b) => (founders.get(a.row.vendor_id)?.qualifiedAt ?? "").localeCompare(founders.get(b.row.vendor_id)?.qualifiedAt ?? ""));
    title = "Founder-eligible (enough verified referrals, not yet a Founder Member), oldest first";
  }
  if (q)
    list = list.filter((p) =>
      [p.row.business_name, p.row.email, p.row.full_name, p.row.category, p.row.home_city_label, p.row.referral_code]
        .filter(Boolean)
        .some((x) => x!.toLowerCase().includes(q))
    );
  if (f.who === "mine") list = list.filter((p) => followupOf.get(p.row.vendor_id) === me.userId);
  if (f.who === "unassigned") list = list.filter((p) => !followupOf.has(p.row.vendor_id));

  const rows = list.slice(0, 300).map((p) => {
    const r = p.row;
    const fd = founders.get(r.vendor_id);
    return {
      id: r.vendor_id,
      label: r.business_name || r.email || "Vendor",
      content: (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/admin/vendors/${r.vendor_id}`} className="font-medium text-gray-900 hover:text-cyan-700">
              {r.business_name || r.email}
            </Link>{" "}
            {r.is_test && <Badge>Test</Badge>} {!r.in_launch_area && !r.verified_at && <Badge tone="amber">Outside NC/SC</Badge>}{" "}
            {r.verified_at && <Badge tone="green">✔ Verified</Badge>} {fd?.founderAt && <Badge tone="amber"><FounderIcon className="-ml-0.5 mr-0.5 inline size-3.5 align-[-2px]" />Founder</Badge>}{" "}
            {fd?.eligible && <Badge tone="amber">Founder-eligible</Badge>} {r.no_shows >= 2 && <Badge tone="red">{r.no_shows} no-shows</Badge>}
            <p className="text-xs text-gray-500">
              {[r.category, r.home_city_label, r.email].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-1 text-xs text-gray-500" title={etDateTime(r.signed_up_at)}>
              Signed up {ageLabel(r.signed_up_at, now)} ago · last in {r.last_sign_in_at ? `${ageLabel(r.last_sign_in_at, now)} ago` : "never"} · next:{" "}
              {p.nextStep?.label ?? (p.currentStep ? STEPS.find((s) => s.key === p.currentStep)?.label : "done")}
              {r.nudges ? ` · ${r.nudges} nudge${r.nudges === 1 ? "" : "s"}, last ${ageLabel(r.last_nudge_at, now)} ago` : ""}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <ReadinessBar pct={p.readiness} />
            <span className="text-xs text-gray-500">
              Verification {p.verificationDone}/3 · verified referrals {fd?.verifiedReferrals ?? 0} · wallet {money(r.wallet_cents)}
            </span>
            <Assignee type="followup" id={r.vendor_id} assigneeId={followupOf.get(r.vendor_id) ?? null} team={options} meId={me.userId} />
          </div>
        </div>
      ),
    };
  });

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Vendors</h1>
      <p className="mt-1 mb-4 text-sm text-gray-600">{title}</p>
      <FilterBar path="/admin/vendors" sp={sp} filters={f} env={envLabel()} publicRelease={isPublicRelease()} showRange={filter === "new" || filter === "stuck_at"} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((x) => (
          <Link
            key={x.key}
            href={withParams("/admin/vendors", sp, { filter: x.key === "all" ? null : x.key, step: null })}
            className={clsx(
              "rounded-lg px-3 py-1.5 text-sm",
              (filter === x.key || (x.key === "all" && !FILTER_KEYS.includes(filter))) && !(filter === "stuck_at")
                ? "bg-cyan-50 font-semibold text-cyan-800"
                : "text-gray-600 hover:bg-gray-100"
            )}
          >
            {x.label}
          </Link>
        ))}
        <form action="/admin/vendors" className="ml-auto">
          {Object.entries(sp).map(([k, v]) => (typeof v === "string" && k !== "q" ? <input key={k} type="hidden" name={k} value={v} /> : null))}
          <input type="search" name="q" defaultValue={q} placeholder="Search name, email, city, code" className={fieldSmClasses} />
        </form>
      </div>
      <section className={clsx(panelClasses, "p-4")}>
        <p className="mb-2 text-sm text-gray-600">
          {list.length} vendor{list.length === 1 ? "" : "s"}
          {list.length > 300 ? " (showing 300)" : ""}. Nudges go from Knotly; each vendor gets the email for the step they&apos;re on.
        </p>
        {rows.length === 0 ? <p className="text-sm text-gray-500">No vendors match.</p> : <BulkNudge rows={rows} />}
      </section>
    </div>
  );
}
