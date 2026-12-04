// src/components/dashboard/VendorShell.tsx — the vendor's dashboard frame (sidebar with the
// "Leads" count, and the account block with photo and Sign out). Used by the dashboard
// pages and by /inbox, so Messages opens inside it.
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import AccountBlock from "@/components/dashboard/AccountBlock";
import { removeAvatarAction, signOutAction, uploadAvatarAction } from "@/app/vendor/dashboard/actions";
import { avatarUrl } from "@/lib/actions/avatar";
import { requireVendor } from "@/lib/vendor-session";
import { needsReload, type WalletSummary } from "@/lib/wallet-view";
import { sidebarLabel, type VerificationStatus } from "@/lib/verification";

export default async function VendorShell({ children }: { children: React.ReactNode }) {
  const { sb, userId } = await requireVendor();
  const [{ count }, { data: profile }, { data: vendor }, { data: wallet }, { data: verification }] = await Promise.all([
    // Decisions waiting on the vendor (RLS: their own).
    sb.from("escalations").select("id", { count: "exact", head: true }).neq("status", "resolved"),
    // Older databases may not have the avatar column yet; fall back to no photo rather than failing.
    sb.from("profiles").select("full_name, email, avatar_path").eq("id", userId).maybeSingle(),
    sb.from("vendors").select("business_name").eq("id", userId).maybeSingle(),
    // Low-balance dot on Account (Pay as you go under the reload threshold).
    sb.rpc("wallet_summary"),
    // "Get verified (1/3)" until verified; an error (e.g. before the migration) just hides it.
    sb.rpc("vendor_verification_status"),
  ]);
  const verify = ((verification ?? []) as VerificationStatus[])[0];
  const verifyLabel = verification ? sidebarLabel(verify) : null;
  const photo = await avatarUrl(sb, profile?.avatar_path);

  const links = [
    { href: "/vendor/dashboard/leads", label: "Leads", icon: "inbox" as const, badge: count ?? 0 },
    { href: "/inbox", label: "Messages", icon: "message" as const },
    { href: "/vendor/dashboard/business", label: "Business", icon: "store" as const },
    { href: "/vendor/dashboard/portfolio", label: "Portfolio", icon: "image" as const },
    { href: "/vendor/dashboard/packages", label: "Packages & Add-ons", icon: "package" as const },
    { href: "/vendor/dashboard/knowledge", label: "Knowledge", icon: "book" as const },
    { href: "/vendor/dashboard/agent", label: "Agent Settings", icon: "bot" as const },
    { href: "/vendor/dashboard/availability", label: "Availability", icon: "calendar" as const },
    { href: "/vendor/dashboard/referrals", label: "Refer a vendor", icon: "userPlus" as const },
    { href: "/vendor/dashboard/account", label: "Account", icon: "card" as const, dot: needsReload(((wallet ?? []) as WalletSummary[])[0]) },
    ...(verifyLabel ? [{ href: "/vendor/dashboard/verification", label: verifyLabel, icon: "shield" as const }] : []),
  ];
  return (
    <DashboardShell
      links={links}
      help="vendor"
      footer={
        <AccountBlock
          name={vendor?.business_name || profile?.full_name || profile?.email || "Your account"}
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
