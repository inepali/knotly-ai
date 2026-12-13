// src/components/dashboard/VendorShell.tsx — the vendor's dashboard frame (sidebar with the
// "Leads" count, and the header bar with photo, Messages and Sign out). Used by the dashboard
// pages and by /inbox, so Messages opens inside it.
import { Suspense } from "react";
import { cookies } from "next/headers";
import PublicPageSavedNotice from "@/components/dashboard/PublicPageSavedNotice";
import { PUBLIC_SAVED_COOKIE_NAME } from "@/components/dashboard/public-page-saved";
import RoleNotice from "@/components/auth/RoleNotice";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import DashboardHeader from "@/components/dashboard/DashboardHeader";
import { removeAvatarAction, signOutAction, uploadAvatarAction } from "@/app/vendor/dashboard/actions";
import { avatarUrl } from "@/lib/actions/avatar";
import { requireVendor } from "@/lib/vendor-session";
import { countUnread } from "@/lib/mailbox";
import { needsReload, type WalletSummary } from "@/lib/wallet-view";

export default async function VendorShell({ children }: { children: React.ReactNode }) {
  const { sb, userId } = await requireVendor();
  const [{ count }, { data: profile }, { data: vendor }, { data: wallet }] = await Promise.all([
    // Decisions waiting on the vendor (RLS: their own).
    sb.from("escalations").select("id", { count: "exact", head: true }).neq("status", "resolved"),
    // Older databases may not have the avatar column yet; fall back to no photo rather than failing.
    sb.from("profiles").select("full_name, email, avatar_path").eq("id", userId).maybeSingle(),
    sb.from("vendors").select("business_name").eq("id", userId).maybeSingle(),
    // Low-balance dot on Account (Pay as you go under the reload threshold).
    sb.rpc("wallet_summary"),
  ]);
  const [photo, unread] = await Promise.all([avatarUrl(sb, profile?.avatar_path), countUnread(sb, "vendor")]);
  // Set by a save that changed the public page (src/lib/vendor-public-refresh.ts).
  const saved = (await cookies()).get(PUBLIC_SAVED_COOKIE_NAME)?.value ?? null;
  const savedPath = saved && /^\/wedding-vendors\/[a-z0-9/-]+$/.test(saved) ? saved : null;

  const links = [
    { href: "/vendor/dashboard/leads", label: "Leads", icon: "inbox" as const, badge: count ?? 0 },
    { href: "/vendor/dashboard/business", label: "Business", icon: "store" as const },
    { href: "/vendor/dashboard/portfolio", label: "Portfolio", icon: "image" as const },
    { href: "/vendor/dashboard/packages", label: "Packages", icon: "package" as const },
    { href: "/vendor/dashboard/knowledge", label: "Knowledge", icon: "book" as const },
    { href: "/vendor/dashboard/agent", label: "Agent Settings", icon: "bot" as const },
    { href: "/vendor/dashboard/availability", label: "Availability", icon: "calendar" as const },
    // Account holds the wallet, Get Verified and Refer a Friend sections.
    {
      href: "/vendor/dashboard/account",
      label: "Account",
      icon: "card" as const,
      dot: needsReload(((wallet ?? []) as WalletSummary[])[0]),
    },
  ];
  return (
    <DashboardShell
      links={links}
      help="vendor"
      header={
        <DashboardHeader
          name={vendor?.business_name || profile?.full_name || null}
          email={profile?.email ?? null}
          avatarUrl={photo}
          unread={unread}
          uploadAvatarAction={uploadAvatarAction}
          removeAvatarAction={removeAvatarAction}
          signOutAction={signOutAction}
        />
      }
    >
      <Suspense>
        <RoleNotice role="vendor" />
      </Suspense>
      <PublicPageSavedNotice path={savedPath} />
      {children}
    </DashboardShell>
  );
}
