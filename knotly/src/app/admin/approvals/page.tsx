// Admin: requests for owner-only actions (admin-dashboard-spec.md §1a, A10). Admins see their own
// requests; owners approve (the action then runs once, logged with both names) or reject.
import Link from "next/link";
import clsx from "clsx";
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { panelClasses } from "@/components/ui/fields";
import { loadAssignments, loadTeam, nameMap } from "@/lib/admin/data";
import { ageLabel, etDateTime } from "@/lib/admin/time";
import { Badge, money } from "@/components/admin/dashboard/Bits";
import Assignee from "@/components/admin/dashboard/Assignee";
import { ApprovalDecision } from "@/components/admin/dashboard/OwnerControls";

export const metadata = { title: "Approvals · Knotly admin" };
export const dynamic = "force-dynamic";

type Req = {
  id: string;
  requested_by: string;
  action: "wallet_adjust" | "revoke_verification" | "set_test_vendor";
  vendor_id: string;
  payload: { cents?: number; is_test?: boolean };
  reason: string;
  status: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
};

function describe(r: Req) {
  if (r.action === "wallet_adjust") return `${(r.payload.cents ?? 0) < 0 ? "Debit" : "Credit"} wallet ${money(Math.abs(r.payload.cents ?? 0))}`;
  if (r.action === "set_test_vendor") return r.payload.is_test ? "Mark as test vendor" : "Mark as real vendor";
  return "Revoke verification";
}

export default async function ApprovalsPage() {
  const me = await requireAdmin();
  let q = db.from("owner_approval_requests").select("*").order("created_at", { ascending: false }).limit(200);
  if (!me.isOwner) q = q.eq("requested_by", me.userId);
  const [{ data }, team, assignments] = await Promise.all([q, loadTeam(me.userId), loadAssignments(["approval"])]);
  const rows = (data ?? []) as Req[];
  const ids = [...new Set(rows.map((r) => r.vendor_id))];
  const { data: vendors } = ids.length ? await db.from("vendors").select("id, business_name").in("id", ids) : { data: [] };
  const vname = new Map(((vendors ?? []) as { id: string; business_name: string }[]).map((v) => [v.id, v.business_name]));
  const names = nameMap(team);
  const options = team.map((t) => ({ id: t.id, name: t.full_name || t.email || "Admin", owner: t.admin_level === "owner" }));
  const assignee = (id: string) => assignments.find((a) => a.target_id === id)?.admin_id ?? null;
  const pending = rows.filter((r) => r.status === "pending");
  const decided = rows.filter((r) => r.status !== "pending");
  const now = new Date();

  const card = (r: Req, open: boolean) => (
    <li key={r.id} className={clsx(panelClasses, "space-y-2 p-4 text-sm")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-gray-900">
            {describe(r)} ·{" "}
            <Link href={`/admin/vendors/${r.vendor_id}`} className="text-cyan-700 hover:underline">
              {vname.get(r.vendor_id) ?? "vendor"}
            </Link>
          </p>
          <p className="text-gray-600">“{r.reason}”</p>
          <p className="text-xs text-gray-500">
            Asked by {r.requested_by === me.userId ? "you" : (names.get(r.requested_by) ?? "an admin")} {ageLabel(r.created_at, now)} ago
          </p>
          {!open && (
            <p className="mt-1 text-xs text-gray-500">
              <Badge tone={r.status === "approved" ? "green" : r.status === "failed" ? "red" : "gray"}>{r.status}</Badge>{" "}
              {r.decided_by ? `by ${names.get(r.decided_by) ?? "an owner"} ${etDateTime(r.decided_at)}` : ""}
              {r.decision_note ? ` — ${r.decision_note}` : ""}
            </p>
          )}
        </div>
        {open && <Assignee type="approval" id={r.id} assigneeId={assignee(r.id)} team={options} meId={me.userId} ownersOnly />}
      </div>
      {open && me.isOwner && <ApprovalDecision requestId={r.id} />}
      {open && !me.isOwner && <p className="text-xs text-gray-500">Waiting for an owner.</p>}
    </li>
  );

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Owner approvals</h1>
      <p className="mt-1 text-sm text-gray-600">
        {me.isOwner ? "Admins ask here for owner-only actions. Approving runs the action once, logged with both names." : "Your requests for owner-only actions."}
      </p>
      <h2 className="mt-6 text-lg font-semibold">Waiting ({pending.length})</h2>
      {pending.length ? <ul className="mt-3 space-y-3">{pending.map((r) => card(r, true))}</ul> : <p className="mt-2 text-sm text-gray-500">Nothing waiting.</p>}
      <h2 className="mt-10 text-lg font-semibold">Decided</h2>
      {decided.length ? <ul className="mt-3 space-y-3">{decided.map((r) => card(r, false))}</ul> : <p className="mt-2 text-sm text-gray-500">None yet.</p>}
    </div>
  );
}
