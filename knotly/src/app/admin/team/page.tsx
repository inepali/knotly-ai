// Admin: the Knotly team (admin-dashboard-spec.md §1a). Everyone sees who's on it and sets their own
// digest; owners add admins, change levels and remove people. Knotly always keeps one owner.
import clsx from "clsx";
import { requireAdmin } from "@/lib/admin-session";
import { panelClasses } from "@/components/ui/fields";
import { loadTeam } from "@/lib/admin/data";
import { ageLabel } from "@/lib/admin/time";
import { AdminChip } from "@/components/admin/dashboard/Assignee";
import { Badge } from "@/components/admin/dashboard/Bits";
import { AddAdminForm, AdminLevelControl, DigestToggle } from "@/components/admin/dashboard/OwnerControls";

export const metadata = { title: "Team · Knotly admin" };
export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const me = await requireAdmin();
  const team = await loadTeam(me.userId);
  const mine = team.find((t) => t.id === me.userId);
  const now = new Date();
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Team</h1>
      <p className="mt-1 text-sm text-gray-600">
        Admins handle the day-to-day. Owners can also adjust wallets over $20, revoke verification, mark test vendors, change settings and manage the team.
      </p>

      <section className={clsx(panelClasses, "mt-6 p-5")}>
        <h2 className="font-semibold">Your daily digest</h2>
        <div className="mt-2">
          <DigestToggle optedOut={!!mine?.digest_opt_out} />
        </div>
      </section>

      <section className={clsx(panelClasses, "mt-6 p-5")}>
        <h2 className="font-semibold">People ({team.length})</h2>
        <ul className="mt-3 divide-y divide-gray-100">
          {team.map((t) => {
            const name = t.full_name || t.email || "Admin";
            return (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <AdminChip name={name} me={t.id === me.userId} /> <Badge tone={t.admin_level === "owner" ? "violet" : "gray"}>{t.admin_level === "owner" ? "Owner" : "Admin"}</Badge>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {t.email} · last in {t.last_sign_in_at ? `${ageLabel(t.last_sign_in_at, now)} ago` : "never"}
                    {t.digest_opt_out ? " · digest off" : ""}
                  </p>
                </div>
                {me.isOwner && <AdminLevelControl targetId={t.id} level={t.admin_level} name={name} />}
              </li>
            );
          })}
        </ul>
      </section>

      {me.isOwner && (
        <section className={clsx(panelClasses, "mt-6 p-5")}>
          <h2 className="mb-3 font-semibold">Add someone</h2>
          <AddAdminForm />
        </section>
      )}
    </div>
  );
}
