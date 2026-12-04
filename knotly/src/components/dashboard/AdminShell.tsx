// src/components/dashboard/AdminShell.tsx — the Knotly admin frame: same sidebar as the couple and
// vendor dashboards, with to-do counts and the account block (photo, Sign out). New admin tools
// go in ADMIN_LINKS.
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import AccountBlock from "@/components/dashboard/AccountBlock";
import { removeAvatarAction, signOutAction, uploadAvatarAction } from "@/app/admin/actions";
import { avatarUrl } from "@/lib/actions/avatar";
import { requireAdmin } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { loadSpamQueue } from "@/lib/actions/spam";

/** Vendors waiting on the Knotly team: a booked owner call, or business details to review. */
async function verificationsWaiting() {
  const { count } = await supabaseAdmin
    .from("vendor_verifications")
    .select("vendor_id", { count: "exact", head: true })
    .or("call_status.eq.booked,identity_status.eq.in_review");
  return count ?? 0;
}

export default async function AdminShell({ children }: { children: React.ReactNode }) {
  const { userId } = await requireAdmin();
  const sb = await supabaseServer();
  const [{ data: profile }, spam, verify] = await Promise.all([
    sb.from("profiles").select("full_name, email, avatar_path").eq("id", userId).maybeSingle(),
    loadSpamQueue(supabaseAdmin).catch(() => []),
    verificationsWaiting().catch(() => 0),
  ]);
  const photo = await avatarUrl(sb, profile?.avatar_path);

  const links = [
    { href: "/admin", label: "Overview" },
    { href: "/admin/verifications", label: "Verifications", badge: verify },
    { href: "/admin/spam-reports", label: "Spam reports", badge: spam.length },
    { href: "/admin/pricing", label: "Vendor pricing" },
  ];
  return (
    <DashboardShell
      links={links}
      footer={
        <AccountBlock
          name={profile?.full_name || profile?.email || "Knotly admin"}
          avatarUrl={photo}
          uploadAvatarAction={uploadAvatarAction}
          removeAvatarAction={removeAvatarAction}
          signOutAction={signOutAction}
        />
      }
    >
      {children}
    </DashboardShell>
  );
}
