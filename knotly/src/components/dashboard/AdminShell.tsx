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

/** Owner calls waiting for a time, or today's / overdue calls to mark. */
async function meetingsWaiting() {
  const { count } = await supabaseAdmin
    .from("admin_meetings")
    .select("id", { count: "exact", head: true })
    .or(`status.eq.requested,and(status.eq.scheduled,scheduled_at.lt.${new Date(Date.now() + 86_400_000).toISOString()})`);
  return count ?? 0;
}

async function approvalsWaiting() {
  const { count } = await supabaseAdmin.from("owner_approval_requests").select("id", { count: "exact", head: true }).eq("status", "pending");
  return count ?? 0;
}

async function categoryRequestsWaiting() {
  const { count } = await supabaseAdmin
    .from("vendor_category_change_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return count ?? 0;
}

/** Vendors waiting on the Knotly team: a booked owner call, or business details to review. */
async function verificationsWaiting() {
  const { count } = await supabaseAdmin
    .from("vendor_verifications")
    .select("vendor_id", { count: "exact", head: true })
    .or("call_status.eq.booked,identity_status.eq.in_review");
  return count ?? 0;
}

export default async function AdminShell({ children }: { children: React.ReactNode }) {
  const { userId, isOwner } = await requireAdmin();
  const sb = await supabaseServer();
  const [{ data: profile }, spam, verify, meetings, approvals, categoryRequests] = await Promise.all([
    sb.from("profiles").select("full_name, email, avatar_path").eq("id", userId).maybeSingle(),
    loadSpamQueue(supabaseAdmin).catch(() => []),
    verificationsWaiting().catch(() => 0),
    meetingsWaiting().catch(() => 0),
    approvalsWaiting().catch(() => 0),
    categoryRequestsWaiting().catch(() => 0),
  ]);
  const photo = await avatarUrl(sb, profile?.avatar_path);

  const links = [
    { href: "/admin", label: "Home" },
    { href: "/admin/vendors", label: "Vendors" },
    { href: "/admin/meetings", label: "Meetings", badge: meetings },
    { href: "/admin/verifications", label: "Verifications", badge: verify },
    { href: "/admin/approvals", label: isOwner ? "Approvals" : "My requests", badge: isOwner ? approvals : undefined },
    { href: "/admin/spam-reports", label: "Spam reports", badge: spam.length },
    { href: "/admin/category-requests", label: "Category requests", badge: categoryRequests },
    { href: "/admin/metros", label: "Metro areas" },
    { href: "/admin/promos", label: "Homepage promos" },
    { href: "/admin/blog", label: "Blog" },
    { href: "/admin/templates", label: "Website templates" },
    { href: "/admin/traditions", label: "Tradition packs" },
    { href: "/admin/nudges", label: "Nudge emails" },
    { href: "/admin/team", label: "Team" },
    { href: "/admin/audit", label: "Audit log" },
    ...(isOwner ? [{ href: "/admin/pricing", label: "Vendor pricing" }] : []),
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
