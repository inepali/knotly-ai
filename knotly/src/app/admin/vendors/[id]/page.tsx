// Admin: one vendor, everything in one place (admin-dashboard-spec.md §8) — onboarding, meetings,
// leads, wallet, AI use, notes and a timeline of every event with the admin who did it.
import Link from "next/link";
import { notFound } from "next/navigation";
import clsx from "clsx";
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { panelClasses } from "@/components/ui/fields";
import { loadAssignments, loadMeetings, loadSetting, loadTeam, loadVendors, nameMap } from "@/lib/admin/data";
import { STEPS } from "@/lib/admin/onboarding";
import { DEFAULT_TEMPLATES, mayNudge, templateFor } from "@/lib/admin/nudges";
import { ageLabel, etDateTime, toEtLocalInput } from "@/lib/admin/time";
import { vendorPath } from "@/lib/vendor-seo";
import { Badge, ReadinessBar, money } from "@/components/admin/dashboard/Bits";
import Assignee from "@/components/admin/dashboard/Assignee";
import MeetingActions from "@/components/admin/dashboard/MeetingActions";
import { NudgeButton } from "@/components/admin/dashboard/NudgeControls";
import { GrantFounder, NoteForm, RevokeVerification, TestVendorToggle, WalletForm, type FounderCriterion } from "@/components/admin/dashboard/VendorAdminActions";
import { FounderIcon } from "@/components/listing/FounderBadge";
import { loadFounderFacts, loadFounderProgram } from "@/lib/founders";
import { ReleaseCategory } from "@/components/admin/CategoryRequestActions";

export const metadata = { title: "Vendor · Knotly admin" };
export const dynamic = "force-dynamic";

const TABS = ["overview", "onboarding", "meetings", "leads", "wallet", "notes", "activity"] as const;
type Tab = (typeof TABS)[number];

export default async function VendorAdminPage(props: PageProps<"/admin/vendors/[id]">) {
  const me = await requireAdmin();
  const { id } = await props.params;
  const sp = await props.searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "overview";
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();

  const [{ progress, events }, team, meetings, assignments, notes, audit, nudges, wallet, leads, verEvents, ai, aiReplies, listing, lockRow, founderFacts, founderProgram] = await Promise.all([
    loadVendors(me.userId, { vendorId: id }),
    loadTeam(me.userId),
    loadMeetings(me.userId, id),
    loadAssignments(["followup", "meeting"]),
    db.from("admin_notes").select("id, admin_id, body, created_at").eq("vendor_id", id).order("created_at", { ascending: false }).limit(100),
    db.from("admin_audit_log").select("id, admin_id, action, reason, approved_by, after, created_at").eq("target_id", id).order("created_at", { ascending: false }).limit(200),
    db.from("nudge_sends").select("id, step, admin_id, sent_at, resend_id").eq("vendor_id", id).order("sent_at", { ascending: false }),
    db.from("wallet_transactions").select("id, kind, amount_cents, note, created_at").eq("vendor_id", id).order("created_at", { ascending: false }).limit(100),
    db.from("vendor_leads").select("status, fee_cents, created_at").eq("vendor_id", id).limit(2000),
    db.from("vendor_verification_events").select("id, actor, kind, note, created_at").eq("vendor_id", id).order("created_at", { ascending: false }).limit(100),
    db.from("ai_usage").select("id", { count: "exact", head: true }).eq("vendor_id", id).gte("created_at", monthStart),
    db.from("ai_usage").select("id", { count: "exact", head: true }).eq("vendor_id", id).eq("counts_as_reply", true).gte("created_at", monthStart),
    // For "View public page": the SEO page lives at /wedding-vendors/{city}/{category}/{slug}, not /vendors/{id}
    // (that one is the couples-only profile and 404s for admins).
    db.from("vendors").select("slug, metro_slug, category, published").eq("id", id).maybeSingle(),
    // "What you do" lock (vendor-category-lock-spec.md); separate so the page works before that migration.
    db.from("vendors").select("category_locked_at").eq("id", id).maybeSingle(),
    // Founder Member (founder-vendors-spec.md v2).
    loadFounderFacts(db, me.userId),
    loadFounderProgram(db),
  ]);
  const categoryLocked = !!(lockRow.data as { category_locked_at?: string | null } | null)?.category_locked_at;
  const p = progress[0];
  if (!p) notFound();
  const r = p.row;
  const names = nameMap(team);
  const who = (x: string | null | undefined) => (x ? (x === me.userId ? "You" : (names.get(x) ?? (x === id ? "Vendor" : "Someone"))) : "System");
  const options = team.map((t) => ({ id: t.id, name: t.full_name || t.email || "Admin", owner: t.admin_level === "owner" }));
  const followup = assignments.find((a) => a.target_type === "followup" && a.target_id === id)?.admin_id ?? null;
  const meetingAssignee = (mid: string) => assignments.find((a) => a.target_type === "meeting" && a.target_id === mid)?.admin_id ?? null;

  const step = p.currentStep && DEFAULT_TEMPLATES[p.currentStep] ? p.currentStep : null;
  const tpl = step ? templateFor(step, await loadSetting(`nudge_template:${step}`)) : null;
  const nudgeBlock = !mayNudge({ isTest: r.is_test, env: process.env.VERCEL_ENV })
    ? "test vendor (never on production)"
    : !r.email
      ? "no email"
      : !tpl
        ? "nothing to nudge about"
        : (nudges.data ?? []).length >= 4
          ? "4 already sent"
          : r.last_nudge_at && now.getTime() - new Date(r.last_nudge_at).getTime() < 5 * 86_400_000
            ? `nudged ${ageLabel(r.last_nudge_at, now)} ago (wait 5 days)`
            : undefined;

  const lv = listing.data as { slug: string | null; metro_slug: string | null; category: string; published: boolean | null } | null;
  const publicPath = lv ? vendorPath(lv) : null;
  const publicNote = !lv ? null : !lv.published ? "Not published yet" : !publicPath ? "No public address yet (needs a metro area)" : null;

  // Founder Member: status and the criteria checklist for the grant dialog (spec §2).
  const founder = founderFacts.get(id) ?? null;
  const founderAt = founder?.founderAt ?? null;
  const spotsLeft = founderProgram ? Math.max(founderProgram.limit - founderProgram.taken, 0) : null;
  const refsNeeded = founderProgram?.bonusReferrals ?? null;
  const refs = founder?.verifiedReferrals ?? 0;
  const founderCriteria: FounderCriterion[] = [
    {
      label: refsNeeded ? `${Math.min(refs, refsNeeded)} of ${refsNeeded} referred vendors verified` : `${refs} referred vendors verified`,
      met: refsNeeded !== null && refs >= refsNeeded,
      blocking: true,
    },
    { label: "Verified business", met: !!r.verified_at, blocking: false },
    { label: "Public page published", met: !!lv?.published, blocking: false },
    { label: "Not a test vendor", met: !r.is_test, blocking: true },
    { label: "In launch area", met: !!r.in_launch_area, blocking: false },
    {
      label: founderProgram && spotsLeft !== null ? `${spotsLeft} of ${founderProgram.limit} spots left` : "Spots left unknown",
      met: spotsLeft !== null && spotsLeft > 0,
      blocking: true,
    },
  ];
  const founderBy = !founderAt ? null : founder?.grantedBy ? `by ${who(founder.grantedBy)}` : "original founder";

  const leadRows = (leads.data ?? []) as { status: string; fee_cents: number | null }[];
  const leadCount = (s: string) => leadRows.filter((l) => l.status === s).length;

  // Timeline: every event, newest first.
  type Ev = { at: string; text: string; by?: string };
  const timeline: Ev[] = [
    ...events.map((e) => ({ at: e.at, text: `Step: ${STEPS.find((s) => s.key === e.step)?.label ?? e.step}${e.source === "backfill" ? " (time unknown)" : ""}` })),
    ...((verEvents.data ?? []) as { actor: string | null; kind: string; note: string | null; created_at: string }[]).map((e) => ({
      at: e.created_at,
      text: `Verification: ${e.kind.replace(/_/g, " ")}${e.note ? ` — ${e.note}` : ""}`,
      by: who(e.actor),
    })),
    ...((audit.data ?? []) as { admin_id: string | null; action: string; reason: string | null; approved_by: string | null; created_at: string }[]).map((a) => ({
      at: a.created_at,
      text: `${a.action.replace(/_/g, " ")}${a.reason ? ` — ${a.reason}` : ""}${a.approved_by ? ` (approved by ${who(a.approved_by)})` : ""}`,
      by: who(a.admin_id),
    })),
    ...((wallet.data ?? []) as { kind: string; amount_cents: number; note: string | null; created_at: string }[])
      .filter((w) => ["topup", "adjust", "promo", "refund", "lead_credit"].includes(w.kind))
      .map((w) => ({ at: w.created_at, text: `Wallet ${w.kind}: ${money(w.amount_cents)}${w.note ? ` — ${w.note}` : ""}` })),
  ]
    .filter((e) => !!e.at)
    .sort((a, b) => b.at.localeCompare(a.at));

  const tabLink = (t: Tab) => `/admin/vendors/${id}${t === "overview" ? "" : `?tab=${t}`}`;

  return (
    <div>
      <Link href="/admin/vendors" className="text-sm text-cyan-700 hover:underline">
        ← Vendors
      </Link>
      <header className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">{r.business_name || r.email}</h1>
          <p className="mt-1 text-sm text-gray-600">
            {[r.category, r.home_city_label, r.email].filter(Boolean).join(" · ")}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {p.activated && <Badge tone="violet">Activated</Badge>}
            {r.verified_at && <Badge tone="green">✔ Verified</Badge>}
            {founderAt && <Badge tone="amber"><FounderIcon className="-ml-0.5 mr-0.5 inline size-3.5 align-[-2px]" />Founder</Badge>}
            {!r.in_launch_area && <Badge tone="amber">{r.verified_at ? "Outside NC/SC (approved)" : "Outside NC/SC · pending review"}</Badge>}
            {r.is_test && <Badge>Test vendor</Badge>}
            {r.no_shows >= 2 && <Badge tone="red">{r.no_shows} no-shows</Badge>}
            {r.held_leads > 0 && <Badge tone="amber">{r.held_leads} held lead{r.held_leads === 1 ? "" : "s"}</Badge>}
          </div>
        </div>
        <div className="space-y-1 text-right text-sm text-gray-600">
          <ReadinessBar pct={p.readiness} />
          <p>Wallet {money(r.wallet_cents)}</p>
          <p title={etDateTime(r.signed_up_at)}>Signed up {ageLabel(r.signed_up_at, now)} ago</p>
          <p>{r.referral_code ? `Referred with ${r.referral_code}${r.referrer_name ? ` by ${r.referrer_name}` : ""}` : r.provider === "google" ? "Signed up with Google" : "Signed up with email"}</p>
          <div className="flex justify-end">
            <Assignee type="followup" id={id} assigneeId={followup} team={options} meId={me.userId} />
          </div>
        </div>
      </header>

      <nav aria-label="Vendor sections" className="mt-6 flex flex-wrap gap-1 border-b border-gray-200">
        {TABS.map((t) => (
          <Link
            key={t}
            href={tabLink(t)}
            className={clsx("-mb-px border-b-2 px-3 py-2 text-sm capitalize", tab === t ? "border-cyan-700 font-semibold text-cyan-800" : "border-transparent text-gray-600 hover:text-gray-900")}
          >
            {t}
          </Link>
        ))}
      </nav>

      <div className="mt-6 space-y-6">
        {tab === "overview" && (
          <>
            <section className={clsx(panelClasses, "p-5")}>
              <h2 className="font-semibold">Next step</h2>
              <p className="mt-1 text-sm text-gray-600">
                {p.currentStep ? STEPS.find((s) => s.key === p.currentStep)?.label : "Everything's done."}
                {p.nextStep && p.currentStep !== p.nextStep.key ? ` · readiness: ${p.nextStep.label}` : ""}
              </p>
              <div className="mt-3">
                {tpl && step ? (
                  <NudgeButton
                    vendorId={id}
                    stepLabel={STEPS.find((s) => s.key === step)?.short ?? step}
                    subject={tpl.subject}
                    body={tpl.body}
                    disabledReason={nudgeBlock}
                  />
                ) : (
                  <p className="text-xs text-gray-500">Nudge: {nudgeBlock ?? "nothing to nudge about"}</p>
                )}
              </div>
            </section>
            <section className="grid gap-4 sm:grid-cols-3">
              <div className={clsx(panelClasses, "p-4 text-sm")}>
                <p className="text-xs text-gray-500">Leads</p>
                <p className="mt-1 text-lg font-semibold">{leadRows.length}</p>
                <p className="text-xs text-gray-500">
                  {leadCount("held")} held · {leadCount("locked")} locked · {leadCount("spam")} spam
                </p>
              </div>
              <div className={clsx(panelClasses, "p-4 text-sm")}>
                <p className="text-xs text-gray-500">AI this month</p>
                <p className="mt-1 text-lg font-semibold">{aiReplies.count ?? 0} replies</p>
                <p className="text-xs text-gray-500">{ai.count ?? 0} AI calls in all</p>
              </div>
              <div className={clsx(panelClasses, "p-4 text-sm")}>
                <p className="text-xs text-gray-500">Nudges</p>
                <p className="mt-1 text-lg font-semibold">{(nudges.data ?? []).length} of 4</p>
                <p className="text-xs text-gray-500">{r.last_nudge_at ? `last ${ageLabel(r.last_nudge_at, now)} ago` : "none yet"}</p>
              </div>
            </section>
            <section className={clsx(panelClasses, "space-y-4 p-5")}>
              <h2 className="font-semibold">Admin actions</h2>
              <p className="text-xs text-gray-500">Each one needs a reason and is logged. {me.isOwner ? "" : "Owner-only ones send a request to the owners."}</p>
              <GrantFounder
                vendorId={id}
                businessName={r.business_name || r.email || "this vendor"}
                founderAt={founderAt}
                grantedBy={founderBy}
                criteria={founderCriteria}
                bonusText={founderProgram && founderProgram.bonusCents > 0 ? money(founderProgram.bonusCents) : null}
              />
              <TestVendorToggle vendorId={id} isTest={r.is_test} isOwner={me.isOwner} isFounder={!!founderAt} />
              {r.verified_at && <RevokeVerification vendorId={id} isOwner={me.isOwner} />}
              {categoryLocked ? (
                <ReleaseCategory vendorId={id} />
              ) : (
                <p className="text-sm text-gray-600">Category unlocked: the vendor can choose it on their Business page.</p>
              )}
              <p className="text-sm">
                <Link href="/admin/verifications" className="text-cyan-700 hover:underline">
                  Verification queue →
                </Link>{" "}
                {lv?.published && publicPath ? (
                  <a href={publicPath} target="_blank" rel="noreferrer" className="ml-3 text-cyan-700 hover:underline">
                    View public page ↗
                  </a>
                ) : (
                  publicNote && <span className="ml-3 text-xs text-gray-500">Public page: {publicNote.toLowerCase()}</span>
                )}
              </p>
            </section>
          </>
        )}

        {tab === "onboarding" && (
          <section className={clsx(panelClasses, "p-5")}>
            <h2 className="font-semibold">Readiness ({p.readiness}%)</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              {p.items.map((i) => (
                <li key={i.key} className="flex justify-between gap-3">
                  <span className={i.done ? "text-gray-900" : "text-gray-500"}>
                    {i.done ? "✔" : "○"} {i.label}
                  </span>
                  <span className="text-xs text-gray-500">{i.weight}%</span>
                </li>
              ))}
            </ul>
            <h2 className="mt-6 font-semibold">Verification ({p.verificationDone}/3)</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              <li>{p.done.call_done ? "✔" : "○"} Owner call {r.call_status === "booked" ? "(booked)" : ""}</li>
              <li>{p.done.client_review ? "✔" : "○"} Client review</li>
              <li>
                {p.done.identity_approved ? "✔" : "○"} Business identity ({r.identity_status.replace(/_/g, " ")})
              </li>
            </ul>
            <h2 className="mt-6 font-semibold">Step times</h2>
            <ul className="mt-3 space-y-1 text-sm text-gray-600">
              {STEPS.map((s) => {
                const e = events.find((x) => x.step === s.key);
                return (
                  <li key={s.key} className="flex justify-between gap-3">
                    <span>{s.label}</span>
                    <span className="text-xs">{e ? (e.source === "backfill" ? "done (time unknown)" : etDateTime(e.at)) : p.done[s.key] ? "done" : "—"}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {tab === "meetings" && (
          <section className="space-y-3">
            {meetings.length === 0 && <p className="text-sm text-gray-500">No calls yet. A call appears when the vendor clicks &quot;I&apos;ve booked&quot;.</p>}
            {meetings.map((m) => (
              <div key={m.id} className={clsx(panelClasses, "space-y-2 p-4 text-sm")}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">
                    Owner call · <span className="capitalize">{m.status.replace("_", "-")}</span>
                  </p>
                  <Assignee type="meeting" id={m.id} assigneeId={meetingAssignee(m.id)} team={options} meId={me.userId} />
                </div>
                <p className="text-gray-600">
                  {m.scheduled_at ? etDateTime(m.scheduled_at) : `Requested ${ageLabel(m.requested_at, now)} ago, time not entered`}
                  {m.host_name ? ` · host ${m.host_name}` : ""}
                  {m.meet_url && (
                    <>
                      {" · "}
                      <a href={m.meet_url} target="_blank" rel="noreferrer" className="text-cyan-700 underline">
                        Meet link
                      </a>
                    </>
                  )}
                </p>
                {m.outcome_notes && <p className="text-gray-600">{m.outcome_notes}</p>}
                <MeetingActions
                  meetingId={m.id}
                  vendorId={id}
                  status={m.status}
                  scheduledLocal={toEtLocalInput(m.scheduled_at)}
                  meetUrl={m.meet_url}
                  hostId={m.host_admin_id}
                  team={options}
                  meId={me.userId}
                  outsideLaunchArea={!r.in_launch_area}
                />
              </div>
            ))}
          </section>
        )}

        {tab === "leads" && (
          <section className={clsx(panelClasses, "p-5 text-sm")}>
            <h2 className="font-semibold">Leads ({leadRows.length})</h2>
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {["new", "contacted", "converted", "held", "locked", "flagged", "passed", "out_of_area", "spam"].map((s) => (
                <li key={s} className="rounded-lg bg-gray-50 px-3 py-2">
                  <p className="text-xs text-gray-500 capitalize">{s.replace(/_/g, " ")}</p>
                  <p className="font-semibold">{leadCount(s)}</p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-gray-600">Fees fixed on these leads: {money(leadRows.reduce((n, l) => n + (l.fee_cents ?? 0), 0))}</p>
          </section>
        )}

        {tab === "wallet" && (
          <>
            <section className={clsx(panelClasses, "p-5")}>
              <h2 className="font-semibold">Adjust wallet</h2>
              <p className="mt-1 mb-3 text-sm text-gray-600">Balance {money(r.wallet_cents)}.</p>
              <WalletForm vendorId={id} isOwner={me.isOwner} />
            </section>
            <section className={clsx(panelClasses, "p-5")}>
              <h2 className="font-semibold">Transactions</h2>
              <ul className="mt-3 divide-y divide-gray-50 text-sm">
                {((wallet.data ?? []) as { id: number; kind: string; amount_cents: number; note: string | null; created_at: string }[]).map((w) => (
                  <li key={w.id} className="flex justify-between gap-3 py-1.5">
                    <span>
                      {w.kind.replace(/_/g, " ")}
                      {w.note ? <span className="text-gray-500"> — {w.note}</span> : null}
                    </span>
                    <span className={w.amount_cents < 0 ? "text-gray-700" : "text-emerald-700"}>{money(w.amount_cents)}</span>
                    <span className="w-32 text-right text-xs text-gray-500">{etDateTime(w.created_at)}</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        {tab === "notes" && (
          <section className={clsx(panelClasses, "space-y-4 p-5")}>
            <NoteForm vendorId={id} />
            <ul className="space-y-3">
              {((notes.data ?? []) as { id: number; admin_id: string | null; body: string; created_at: string }[]).map((n) => (
                <li key={n.id} className="text-sm">
                  <p className="text-xs text-gray-500">
                    {who(n.admin_id)} · {etDateTime(n.created_at)}
                  </p>
                  <p className="whitespace-pre-wrap text-gray-800">{n.body}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {tab === "activity" && (
          <section className={clsx(panelClasses, "p-5")}>
            <h2 className="font-semibold">Timeline</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {timeline.map((e, i) => (
                <li key={i} className="flex gap-3">
                  <span className="w-32 flex-none text-xs text-gray-500">{etDateTime(e.at)}</span>
                  <span className="text-gray-800">
                    {e.text}
                    {e.by && <span className="text-gray-500"> · {e.by}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
