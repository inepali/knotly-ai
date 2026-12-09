// Admin: owner calls (admin-dashboard-spec.md §6, v1 manual). A call appears when the vendor clicks
// "I've booked"; an admin takes it, enters the time and Meet link from Google Calendar, and marks it
// done (the verification step updates too), no-show or cancelled.
import Link from "next/link";
import clsx from "clsx";
import { requireAdmin } from "@/lib/admin-session";
import { isPublicRelease } from "@/lib/release";
import { panelClasses } from "@/components/ui/fields";
import { envLabel, loadMeetings, loadTeam, type MeetingRow } from "@/lib/admin/data";
import { ageLabel, etDateTime, etDayKey, median, parseRange, toEtLocalInput } from "@/lib/admin/time";
import { Badge, FilterBar, Stat, parseFilters, withParams } from "@/components/admin/dashboard/Bits";
import Assignee from "@/components/admin/dashboard/Assignee";
import MeetingActions from "@/components/admin/dashboard/MeetingActions";

export const metadata = { title: "Meetings · Knotly admin" };
export const dynamic = "force-dynamic";

const VIEWS = [
  { key: "today", label: "Today" },
  { key: "upcoming", label: "Next 7 days" },
  { key: "requested", label: "Requested (no time yet)" },
  { key: "past", label: "Past" },
] as const;
type View = (typeof VIEWS)[number]["key"];

export default async function MeetingsPage(props: PageProps<"/admin/meetings">) {
  const me = await requireAdmin();
  const sp = await props.searchParams;
  const range = parseRange(sp);
  const f = parseFilters(sp, range, "all");
  const view: View = VIEWS.some((v) => v.key === sp.view) ? (sp.view as View) : "today";
  const now = new Date();
  const today = etDayKey(now);
  const [all, team] = await Promise.all([loadMeetings(me.userId), loadTeam(me.userId)]);
  const options = team.map((t) => ({ id: t.id, name: t.full_name || t.email || "Admin", owner: t.admin_level === "owner" }));

  let list = all.filter((m) => f.includeTest || !m.is_test);
  const open = (m: MeetingRow) => m.status === "requested" || m.status === "scheduled";
  const counts = {
    today: list.filter((m) => m.status === "scheduled" && m.scheduled_at && etDayKey(new Date(m.scheduled_at)) <= today).length,
    upcoming: list.filter((m) => m.status === "scheduled" && m.scheduled_at && new Date(m.scheduled_at) > now && new Date(m.scheduled_at).getTime() < now.getTime() + 7 * 86_400_000).length,
    requested: list.filter((m) => m.status === "requested").length,
    past: list.filter((m) => !open(m)).length,
  };
  if (view === "today") list = list.filter((m) => m.status === "scheduled" && m.scheduled_at && etDayKey(new Date(m.scheduled_at)) <= today);
  else if (view === "upcoming")
    list = list.filter((m) => m.status === "scheduled" && m.scheduled_at && new Date(m.scheduled_at) > now && new Date(m.scheduled_at).getTime() < now.getTime() + 7 * 86_400_000);
  else if (view === "requested") list = list.filter((m) => m.status === "requested");
  else list = list.filter((m) => !open(m) && (!m.completed_at || (new Date(m.completed_at) >= range.from && new Date(m.completed_at) < range.to)));
  if (f.who === "mine") list = list.filter((m) => (m.assignee_id ?? m.host_admin_id) === me.userId);
  if (f.who === "unassigned") list = list.filter((m) => !m.assignee_id && !m.host_admin_id);
  list.sort((a, b) =>
    view === "past"
      ? (b.completed_at ?? "").localeCompare(a.completed_at ?? "")
      : (a.scheduled_at ?? a.requested_at).localeCompare(b.scheduled_at ?? b.requested_at)
  );

  // Metrics for the range.
  const inR = (iso: string | null) => !!iso && new Date(iso) >= range.from && new Date(iso) < range.to;
  const requested = all.filter((m) => inR(m.requested_at) && (f.includeTest || !m.is_test));
  const closed = all.filter((m) => !open(m) && inR(m.completed_at) && (f.includeTest || !m.is_test));
  const completed = closed.filter((m) => m.status === "completed");
  const noShows = closed.filter((m) => m.status === "no_show");
  const lead = median(completed.filter((m) => m.completed_at).map((m) => (new Date(m.completed_at!).getTime() - new Date(m.requested_at).getTime()) / 86_400_000));
  const perAdmin = team
    .map((t) => ({ name: t.full_name || t.email || "Admin", n: completed.filter((m) => m.host_admin_id === t.id).length }))
    .filter((x) => x.n);

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Meetings</h1>
      <p className="mt-1 mb-4 text-sm text-gray-600">
        Owner calls. Vendors book on the team&apos;s Google booking page and click &quot;I&apos;ve booked&quot;; enter the time here so everyone sees it.
      </p>
      <FilterBar path="/admin/meetings" sp={sp} filters={f} env={envLabel()} publicRelease={isPublicRelease()} showRange={view === "past"} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label={`Requested · ${range.label}`} value={requested.length} />
        <Stat label="Held" value={completed.length} sub={closed.length ? `${Math.round((completed.length / closed.length) * 100)}% of closed calls` : undefined} />
        <Stat label="No-show rate" value={closed.length ? `${Math.round((noShows.length / closed.length) * 100)}%` : "—"} sub={`${noShows.length} no-show${noShows.length === 1 ? "" : "s"}`} />
        <Stat label="Median days request → call" value={lead === null ? "—" : lead.toFixed(1)} sub={perAdmin.map((x) => `${x.name} ${x.n}`).join(" · ") || undefined} />
      </div>
      <nav className="mb-4 flex flex-wrap gap-1">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={withParams("/admin/meetings", sp, { view: v.key })}
            className={clsx("rounded-lg px-3 py-1.5 text-sm", view === v.key ? "bg-cyan-50 font-semibold text-cyan-800" : "text-gray-600 hover:bg-gray-100")}
          >
            {v.label} <span className="text-gray-500">({counts[v.key]})</span>
          </Link>
        ))}
      </nav>
      {list.length === 0 ? (
        <p className="text-sm text-gray-500">No calls here.</p>
      ) : (
        <ul className="space-y-3">
          {list.map((m) => {
            const overdue = m.status === "scheduled" && m.scheduled_at && new Date(m.scheduled_at).getTime() < now.getTime() - 3_600_000;
            const noHostSoon = m.status === "scheduled" && !m.host_admin_id && m.scheduled_at && new Date(m.scheduled_at).getTime() < now.getTime() + 86_400_000;
            const waitingLong = m.status === "requested" && now.getTime() - new Date(m.requested_at).getTime() > 2 * 86_400_000;
            return (
              <li key={m.id} className={clsx(panelClasses, "space-y-2 p-4 text-sm", (overdue || noHostSoon || waitingLong) && "ring-2 ring-red-200")}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link href={`/admin/vendors/${m.vendor_id}?tab=meetings`} className="font-medium text-gray-900 hover:text-cyan-700">
                      {m.business_name || m.vendor_email}
                    </Link>{" "}
                    {!m.in_launch_area && <Badge tone="amber">Outside NC/SC</Badge>} {m.is_test && <Badge>Test</Badge>}
                    <p className="text-gray-600">
                      {m.status === "requested"
                        ? `Booked ${ageLabel(m.requested_at, now)} ago — time not entered yet`
                        : m.scheduled_at
                          ? `${etDateTime(m.scheduled_at)} ET · ${m.duration_min} min`
                          : ""}
                      {!["requested", "scheduled"].includes(m.status) && ` · ${m.status.replace("_", "-")} ${m.completed_at ? etDateTime(m.completed_at) : ""}`}
                      {m.meet_url && (
                        <>
                          {" · "}
                          <a href={m.meet_url} target="_blank" rel="noreferrer" className="text-cyan-700 underline">
                            Join Meet
                          </a>
                        </>
                      )}
                    </p>
                    {overdue && <p className="text-red-700">Past the call time — mark it done or no-show.</p>}
                    {noHostSoon && <p className="text-red-700">Within 24 h and nobody is hosting.</p>}
                    {m.outcome_notes && <p className="text-gray-500">{m.outcome_notes}</p>}
                  </div>
                  {["requested", "scheduled"].includes(m.status) ? (
                    <Assignee type="meeting" id={m.id} assigneeId={m.assignee_id ?? m.host_admin_id} team={options} meId={me.userId} />
                  ) : (
                    m.host_name && <span className="text-xs text-gray-500">Host: {m.host_name}</span>
                  )}
                </div>
                <MeetingActions
                  meetingId={m.id}
                  vendorId={m.vendor_id}
                  status={m.status}
                  scheduledLocal={toEtLocalInput(m.scheduled_at)}
                  meetUrl={m.meet_url}
                  hostId={m.host_admin_id}
                  team={options}
                  meId={me.userId}
                  outsideLaunchArea={!m.in_launch_area}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
