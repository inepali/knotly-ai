// Admin home (admin-dashboard-spec.md §2–§5): "Needs you", KPI tiles, team workload, new vendor
// sign-ups and the onboarding funnel. Filters live in the URL so links can be shared.
import Link from "next/link";
import clsx from "clsx";
import { requireAdmin } from "@/lib/admin-session";
import { isPublicRelease } from "@/lib/release";
import { panelClasses } from "@/components/ui/fields";
import { envLabel, loadAssignments, loadMeetings, loadMoney, loadQueue, loadTeam, loadVendors, nameMap } from "@/lib/admin/data";
import { cohorts, delta, funnel, kpis, pctLabel, signupSeries, sourceOf, stuckVendors } from "@/lib/admin/onboarding";
import { founderReviewsCard, needCards } from "@/lib/admin/needs";
import { founderReviews, loadFounderFacts, loadFounderSpots } from "@/lib/founders";
import { ageLabel, etDateTime, parseRange } from "@/lib/admin/time";
import { Badge, FilterBar, ReadinessBar, SignupChart, Stat, money, parseFilters, withParams } from "@/components/admin/dashboard/Bits";
import { AdminChip } from "@/components/admin/dashboard/Assignee";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const metadata = { title: "Knotly admin" };
export const dynamic = "force-dynamic";

export default async function AdminHome(props: PageProps<"/admin">) {
  const me = await requireAdmin();
  const sp = await props.searchParams;
  const range = parseRange(sp);
  const f = parseFilters(sp, range);
  const now = new Date();

  const [{ progress: all, events }, queue, team, followups, money1, money0, meetings, founderFacts, founderSpots] = await Promise.all([
    loadVendors(me.userId),
    loadQueue(me.userId, f.includeTest),
    loadTeam(me.userId),
    loadAssignments(["followup", "meeting", "identity_review", "approval"]),
    loadMoney(me.userId, range.from, range.to, f.includeTest),
    loadMoney(me.userId, range.prevFrom, range.prevTo, f.includeTest),
    loadMeetings(me.userId),
    loadFounderFacts(supabaseAdmin, me.userId),
    loadFounderSpots(supabaseAdmin),
  ]);
  const progress = all.filter((p) => f.includeTest || !p.row.is_test);
  const names = nameMap(team);
  const followupOf = new Map(followups.filter((a) => a.target_type === "followup").map((a) => [a.target_id, a.admin_id]));

  // Needs you
  const stuck = stuckVendors(progress, now);
  const stuckCard = {
    total: stuck.length,
    unassigned: stuck.filter((p) => !followupOf.has(p.row.vendor_id)).length,
    mine: stuck.filter((p) => followupOf.get(p.row.vendor_id) === me.userId).length,
    oldestAt: stuck[0]?.row.signed_up_at ?? null,
    red: stuck.some((p) => p.row.signed_up_at && now.getTime() - new Date(p.row.signed_up_at).getTime() > 14 * 86_400_000),
  };
  const founderCard = founderReviewsCard(founderReviews(founderFacts.values(), founderSpots?.left ?? null), now);
  const needs = needCards(queue, stuckCard, [founderCard]).filter((c) => (f.who === "mine" ? c.mine > 0 : f.who === "unassigned" ? c.unassigned > 0 : true));

  // KPIs
  const k = kpis(progress, events, range);
  const k0 = kpis(progress, events, { from: range.prevFrom, to: range.prevTo });
  const inRange = (iso: string | null) => !!iso && new Date(iso) >= range.from && new Date(iso) < range.to;
  const mt = meetings.filter((m) => f.includeTest || !m.is_test);
  const calls = {
    booked: mt.filter((m) => inRange(m.requested_at)).length,
    completed: mt.filter((m) => m.status === "completed" && inRange(m.completed_at)).length,
    noShow: mt.filter((m) => m.status === "no_show" && inRange(m.completed_at)).length,
  };

  // Direct requests in the range (client-direct-request-spec.md §7): sent, outcomes, fees collected.
  const [{ data: reqRows }, { data: reqFees }] = await Promise.all([
    supabaseAdmin
      .from("direct_requests")
      .select("status, decline_reason, vendors(is_test)")
      .gte("created_at", range.from.toISOString())
      .lt("created_at", range.to.toISOString()),
    supabaseAdmin
      .from("wallet_transactions")
      .select("amount_cents, vendors(is_test)")
      .eq("kind", "direct_request")
      .gte("created_at", range.from.toISOString())
      .lt("created_at", range.to.toISOString()),
  ]);
  type ReqRow = { status: string; decline_reason: string | null; vendors: { is_test: boolean | null } | null };
  const reqs = ((reqRows ?? []) as unknown as ReqRow[]).filter((r) => f.includeTest || !r.vendors?.is_test);
  const reqCount = (st: string) => reqs.filter((r) => r.status === st).length;
  const reqFeeCents = ((reqFees ?? []) as unknown as { amount_cents: number; vendors: { is_test: boolean | null } | null }[])
    .filter((r) => f.includeTest || !r.vendors?.is_test)
    .reduce((sum, r) => sum - r.amount_cents, 0);

  // Team workload (this week = last 7 days)
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
  const workload = team.map((t) => ({
    ...t,
    calls: meetings.filter((m) => m.host_admin_id === t.id && m.status === "completed" && m.completed_at && new Date(m.completed_at) >= weekAgo).length,
    open: followups.filter((a) => a.admin_id === t.id).length,
  }));

  const series = signupSeries(progress, range);
  const steps = funnel(progress, events, range, now);
  const recent = progress.filter((p) => inRange(p.row.signed_up_at)).slice(0, 20);
  const showCohorts = sp.view === "cohorts";
  const cohortRows = showCohorts ? cohorts(progress, events, now) : [];

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Knotly admin</h1>
      <p className="mt-1 mb-4 text-sm text-gray-600">
        {range.label}. {f.includeTest ? "Including test vendors." : "Test vendors hidden."}
      </p>
      <FilterBar path="/admin" sp={sp} filters={f} env={envLabel()} publicRelease={isPublicRelease()} />

      {/* Needs you */}
      <section aria-labelledby="needs-title">
        <h2 id="needs-title" className="text-lg font-semibold">
          Needs you
        </h2>
        {needs.length === 0 ? (
          <p className="mt-2 text-sm text-gray-500">Nothing waiting{f.who === "mine" ? " for you" : ""}.</p>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {needs.map((n) => (
              <li key={n.key}>
                <Link href={n.href} className={clsx(panelClasses, "block p-4 hover:ring-cyan-300", n.red && "ring-2 ring-red-300")}>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-medium text-gray-900">{n.label}</p>
                    <span className={clsx("text-xl font-semibold", n.red ? "text-red-700" : "text-gray-900")}>{n.total}</span>
                  </div>
                  <p className="mt-1 text-xs text-gray-500">
                    {n.oldestAt && <>Oldest {ageLabel(n.oldestAt, now)}{n.key === "calls_no_host" ? "" : " ago"} · </>}
                    {n.unassigned} unassigned{n.mine ? ` · ${n.mine} yours` : ""}
                    {n.red && <span className="text-red-700"> · {n.redWhen}</span>}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* KPI tiles */}
      <section aria-labelledby="kpi-title" className="mt-10">
        <h2 id="kpi-title" className="text-lg font-semibold">
          {range.label}
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <Stat label="New vendor sign-ups" value={k.signups} delta={delta(k.signups, k0.signups)} href={withParams("/admin/vendors", sp, { filter: "new" })} />
          <Stat label="Email verified" value={k.contactVerified} sub={pctLabel(k.contactVerified, k.signups)} />
          <Stat label="Activated (100% ready)" value={k.activated} delta={delta(k.activated, k0.activated)} href={withParams("/admin/vendors", sp, { filter: "activated" })} />
          <Stat label="Verified" value={k.verified} delta={delta(k.verified, k0.verified)} href={withParams("/admin/vendors", sp, { filter: "verified" })} />
          <Stat label="Activation rate" value={k.activationRate === null ? "—" : `${Math.round(k.activationRate * 100)}%`} sub={pctLabel(k.cohortActivated, k.signups)} />
          <Stat label="Median days to Activated" value={k.daysToActivated === null ? "—" : k.daysToActivated.toFixed(1)} />
          <Stat label="Median days to Verified" value={k.daysToVerified === null ? "—" : k.daysToVerified.toFixed(1)} />
          <Stat label="Owner calls" value={calls.completed} sub={`${calls.booked} booked · ${calls.noShow} no-show`} href="/admin/meetings" />
          <Stat label="Support" value="—" sub="Help Scout (coming next)" />
          <Stat label="Wallet top-ups" value={money(money1.topupCents)} delta={delta(money1.topupCents / 100, money0.topupCents / 100)} />
          <Stat label="Lead fees charged" value={money(money1.leadFeeCents - money1.leadCreditCents)} sub={money1.leadCreditCents ? `${money(money1.leadCreditCents)} credited back` : undefined} />
          <Stat
            label="Direct requests"
            value={reqs.length}
            sub={`${reqCount("accepted")} accepted · ${reqCount("declined")} declined · ${reqCount("expired")} expired`}
          />
          <Stat label="Request fees charged" value={money(reqFeeCents)} />
          <Stat label="Website Assistant" value={money1.waActive} sub={`${money1.waTrialing} on trial`} />
          <Stat label="Waitlist" value={money1.waitlistCouples + money1.waitlistVendors} sub={`${money1.waitlistCouples} couples · ${money1.waitlistVendors} vendors`} />
        </div>
      </section>

      {/* Team workload */}
      <section aria-labelledby="team-title" className="mt-10">
        <h2 id="team-title" className="text-lg font-semibold">
          Team this week
        </h2>
        <ul className="mt-3 flex flex-wrap gap-3">
          {workload.map((t) => (
            <li key={t.id} className={clsx(panelClasses, "flex items-center gap-4 px-4 py-3 text-sm")}>
              <AdminChip name={t.full_name || t.email || "Admin"} me={t.id === me.userId} />
              <span className="text-gray-600">
                {t.calls} call{t.calls === 1 ? "" : "s"} · {t.open} assigned
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Sign-ups */}
      <section aria-labelledby="signups-title" className="mt-10">
        <h2 id="signups-title" className="text-lg font-semibold">
          New vendor sign-ups
        </h2>
        <div className={clsx(panelClasses, "mt-3 p-4")}>
          <SignupChart buckets={series.buckets} weekly={series.weekly} />
        </div>
        {recent.length === 0 ? (
          <p className="mt-3 text-sm text-gray-500">
            No sign-ups in this range — share the <Link href="/for-vendors" className="text-cyan-700 underline">/for-vendors</Link> page.
          </p>
        ) : (
          <div className={clsx(panelClasses, "mt-3 overflow-x-auto")}>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-gray-500">
                <tr className="border-b border-gray-100">
                  <th className="px-3 py-2 font-medium">Vendor</th>
                  <th className="px-3 py-2 font-medium">Signed up</th>
                  <th className="px-3 py-2 font-medium">Source</th>
                  <th className="px-3 py-2 font-medium">Readiness</th>
                  <th className="px-3 py-2 font-medium">Verification</th>
                  <th className="px-3 py-2 font-medium">Next step</th>
                  <th className="px-3 py-2 font-medium">Follow-up</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {recent.map((p) => {
                  const r = p.row;
                  const fu = followupOf.get(r.vendor_id);
                  return (
                    <tr key={r.vendor_id}>
                      <td className="px-3 py-2">
                        <Link href={`/admin/vendors/${r.vendor_id}`} className="font-medium text-gray-900 hover:text-cyan-700">
                          {r.business_name || r.email}
                        </Link>
                        <p className="text-xs text-gray-500">
                          {[r.category, r.home_city_label].filter(Boolean).join(" · ")}{" "}
                          {!r.in_launch_area && !r.verified_at && <Badge tone="amber">Outside NC/SC</Badge>}
                        </p>
                      </td>
                      <td className="px-3 py-2 text-gray-600" title={etDateTime(r.signed_up_at)}>
                        {ageLabel(r.signed_up_at, now)} ago
                      </td>
                      <td className="px-3 py-2 text-gray-600">
                        {sourceOf(r) === "referral" ? `Referral ${r.referral_code}${r.referrer_name ? ` (${r.referrer_name})` : ""}` : sourceOf(r) === "google" ? "Google" : "Email"}
                      </td>
                      <td className="px-3 py-2">
                        <ReadinessBar pct={p.readiness} />
                      </td>
                      <td className="px-3 py-2 text-gray-600">{r.verified_at ? <Badge tone="green">✔ Verified</Badge> : `${p.verificationDone}/3`}</td>
                      <td className="px-3 py-2 text-gray-600">{p.nextStep?.label ?? "—"}</td>
                      <td className="px-3 py-2">{fu ? <AdminChip name={names.get(fu) ?? "Admin"} me={fu === me.userId} /> : <span className="text-xs text-gray-500">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Funnel */}
      <section aria-labelledby="funnel-title" className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="funnel-title" className="text-lg font-semibold">
            Onboarding funnel
          </h2>
          <nav className="flex gap-3 text-sm">
            <Link href={withParams("/admin", sp, { view: null })} className={clsx(!showCohorts ? "font-semibold text-gray-900" : "text-cyan-700")}>
              Funnel
            </Link>
            <Link href={withParams("/admin", sp, { view: "cohorts" })} className={clsx(showCohorts ? "font-semibold text-gray-900" : "text-cyan-700")}>
              Weekly cohorts
            </Link>
          </nav>
        </div>
        <p className="mt-1 text-xs text-gray-500">
          Vendors who signed up in this range. Stuck = did the step before over 7 days ago, not this one. Days use known step times only.
        </p>
        {!showCohorts ? (
          <div className={clsx(panelClasses, "mt-3 overflow-x-auto")}>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-gray-500">
                <tr className="border-b border-gray-100">
                  <th className="px-3 py-2 font-medium">Step</th>
                  <th className="px-3 py-2 font-medium">Vendors</th>
                  <th className="px-3 py-2 font-medium">of sign-ups</th>
                  <th className="px-3 py-2 font-medium">of previous</th>
                  <th className="px-3 py-2 font-medium">Median days</th>
                  <th className="px-3 py-2 font-medium">Stuck</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {steps.map((s) => (
                  <tr key={s.key} className={clsx((s.key === "activated" || s.key === "verified") && "bg-violet-50/40 font-medium")}>
                    <td className="px-3 py-2">{s.label}</td>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-2">
                        <span className="h-2 rounded-full bg-[#5037C3]" style={{ width: `${Math.max(2, (s.pctOfSignups ?? 0) * 80)}px` }} aria-hidden />
                        {s.count}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-gray-600">{s.pctOfSignups === null ? "—" : `${Math.round(s.pctOfSignups * 100)}%`}</td>
                    <td className="px-3 py-2 text-gray-600">{s.pctOfPrev === null ? "—" : `${Math.round(s.pctOfPrev * 100)}%`}</td>
                    <td className="px-3 py-2 text-gray-600">{s.medianDaysFromPrev ?? "—"}</td>
                    <td className="px-3 py-2">
                      {s.stuck.length ? (
                        <Link href={withParams("/admin/vendors", sp, { filter: "stuck_at", step: s.key, view: null })} className="font-semibold text-amber-700 hover:underline">
                          {s.stuck.length} →
                        </Link>
                      ) : (
                        <span className="text-gray-500">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={clsx(panelClasses, "mt-3 overflow-x-auto")}>
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-gray-500">
                <tr className="border-b border-gray-100">
                  <th className="px-3 py-2 font-medium">Week of</th>
                  <th className="px-3 py-2 font-medium">Vendors</th>
                  {[1, 2, 4, 8].map((w) => (
                    <th key={`a${w}`} className="px-3 py-2 font-medium">
                      Activated wk {w}
                    </th>
                  ))}
                  {[1, 2, 4, 8].map((w) => (
                    <th key={`v${w}`} className="px-3 py-2 font-medium">
                      Verified wk {w}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {cohortRows.map((c) => (
                  <tr key={c.week}>
                    <td className="px-3 py-2">{c.week}</td>
                    <td className="px-3 py-2">{c.size}</td>
                    {[...c.activated, ...c.verified].map((v, i) => (
                      <td key={i} className="px-3 py-2 text-gray-600">
                        {v === null ? "·" : `${Math.round(v * 100)}%`}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
