// Admin: the audit log (admin-dashboard-spec.md §10). Insert-only; filter by admin, action or vendor.
import Link from "next/link";
import clsx from "clsx";
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin as db } from "@/lib/supabase/admin";
import { panelClasses } from "@/components/ui/fields";
import { loadTeam, nameMap } from "@/lib/admin/data";
import { etDateTime } from "@/lib/admin/time";
import { withParams } from "@/components/admin/dashboard/Bits";

export const metadata = { title: "Audit log · Knotly admin" };
export const dynamic = "force-dynamic";

type Row = {
  id: number;
  admin_id: string | null;
  admin_level: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  reason: string | null;
  approved_by: string | null;
  before: unknown;
  after: unknown;
  created_at: string;
};

export default async function AuditPage(props: PageProps<"/admin/audit">) {
  const me = await requireAdmin();
  const sp = await props.searchParams;
  const admin = typeof sp.admin === "string" && /^[0-9a-f-]{36}$/i.test(sp.admin) ? sp.admin : "";
  const action = typeof sp.action === "string" && /^[a-z_]{2,60}$/.test(sp.action) ? sp.action : "";
  const target = typeof sp.target === "string" && /^[0-9a-f-]{36}$/i.test(sp.target) ? sp.target : "";
  let q = db.from("admin_audit_log").select("*").order("created_at", { ascending: false }).limit(300);
  if (admin) q = q.eq("admin_id", admin);
  if (action) q = q.eq("action", action);
  if (target) q = q.eq("target_id", target);
  const [{ data, error }, team] = await Promise.all([q, loadTeam(me.userId)]);
  const names = nameMap(team);
  const rows = (data ?? []) as Row[];
  const show = (v: unknown) => (v === null || v === undefined ? "" : JSON.stringify(v));

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Audit log</h1>
      <p className="mt-1 text-sm text-gray-600">Every admin action. Nothing here can be edited or deleted. Verification events also show on each vendor&apos;s timeline.</p>
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <Link href="/admin/audit" className={clsx("rounded-lg px-3 py-1.5", !admin && !action && !target ? "bg-cyan-50 font-semibold text-cyan-800" : "text-gray-600 hover:bg-gray-100")}>
          All
        </Link>
        {team.map((t) => (
          <Link key={t.id} href={withParams("/admin/audit", sp, { admin: t.id })} className={clsx("rounded-lg px-3 py-1.5", admin === t.id ? "bg-cyan-50 font-semibold text-cyan-800" : "text-gray-600 hover:bg-gray-100")}>
            {t.full_name || t.email}
          </Link>
        ))}
      </div>
      {error && <p role="alert" className="mt-4 text-red-700">{error.message}</p>}
      <div className={clsx(panelClasses, "mt-4 overflow-x-auto")}>
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-gray-500">
            <tr className="border-b border-gray-100">
              <th className="px-3 py-2 font-medium">When (ET)</th>
              <th className="px-3 py-2 font-medium">Who</th>
              <th className="px-3 py-2 font-medium">Action</th>
              <th className="px-3 py-2 font-medium">On</th>
              <th className="px-3 py-2 font-medium">Reason / change</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-3 py-2 whitespace-nowrap text-gray-600">{etDateTime(r.created_at)}</td>
                <td className="px-3 py-2">
                  {r.admin_id ? names.get(r.admin_id) ?? "Former admin" : "—"}
                  {r.admin_level === "owner" && <span className="text-xs text-violet-700"> (owner)</span>}
                  {r.approved_by && <p className="text-xs text-gray-500">approved by {names.get(r.approved_by) ?? "an owner"}</p>}
                </td>
                <td className="px-3 py-2">
                  <Link href={withParams("/admin/audit", sp, { action: r.action })} className="text-cyan-700 hover:underline">
                    {r.action.replace(/_/g, " ")}
                  </Link>
                </td>
                <td className="px-3 py-2 text-gray-600">
                  {r.target_type === "vendor" && r.target_id ? (
                    <Link href={`/admin/vendors/${r.target_id}`} className="text-cyan-700 hover:underline">
                      vendor
                    </Link>
                  ) : (
                    r.target_type
                  )}
                </td>
                <td className="max-w-md px-3 py-2 text-gray-600">
                  {r.reason}
                  {(r.before !== null || r.after !== null) && (
                    <p className="font-mono text-xs break-all text-gray-500">
                      {show(r.before)} → {show(r.after)}
                    </p>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
