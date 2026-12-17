// src/components/dashboard/CoupleShell.tsx — the couple's dashboard frame (sidebar + header bar).
// Used by the dashboard pages and by /inbox, so Messages opens inside the same layout.
import { Suspense } from "react";
import RoleNotice from "@/components/auth/RoleNotice";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import DashboardHeader from "@/components/dashboard/DashboardHeader";
import { removeAvatarAction, signOutAction, uploadAvatarAction } from "@/app/client/dashboard/actions";
import { avatarUrl } from "@/lib/actions/avatar";
import { requireCouple } from "@/lib/couple-session";
import { countUnread } from "@/lib/mailbox";
import { getProject } from "@/lib/actions/wedding";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { NavIconName } from "@/components/dashboard/NavIcons";
import { devUnlockAll, ensureDevAddons } from "@/lib/dev-addons";

const PLANNING = [
  { href: "/client/dashboard/our-wedding", label: "Our Wedding", icon: "heart" as const },
  { href: "/client/dashboard/venue", label: "Venue", icon: "venue" as const },
  { href: "/client/dashboard/budget", label: "Budget", icon: "wallet" as const },
  { href: "/client/dashboard/guests", label: "Guest List", icon: "users" as const },
  { href: "/client/dashboard/wedding-party", label: "Wedding Party", icon: "party" as const },
  { href: "/client/dashboard/checklist", label: "Checklist", icon: "list" as const },
];
// Paid add-ons (one-time, per wedding). Locked ones open their preview page.
const ADDON_LINKS: { href: string; label: string; icon: NavIconName; key: string }[] = [
  { href: "/client/dashboard/website", label: "Website", icon: "globe", key: "website" },
  { href: "/client/dashboard/rsvp", label: "RSVP", icon: "check", key: "rsvp" },
  { href: "/client/dashboard/registry", label: "Registry", icon: "gift", key: "registry" },
  { href: "/client/dashboard/invitations", label: "Invitations", icon: "mail", key: "invitations" },
  { href: "/client/dashboard/seating", label: "Seating", icon: "seating", key: "seating" },
  { href: "/client/dashboard/timeline", label: "Timeline", icon: "clock", key: "timeline" },
  { href: "/client/dashboard/shot-list", label: "Shot List", icon: "aperture", key: "shot_list" },
  { href: "/client/dashboard/photos", label: "Photos", icon: "camera", key: "photo_share" },
  { href: "/client/dashboard/thank-you", label: "Thank-Yous", icon: "send", key: "thank_you" },
];

export default async function CoupleShell({ children }: { children: React.ReactNode }) {
  const { sb, userId } = await requireCouple();
  // Older databases may not have the avatar column yet; fall back to no photo rather than failing.
  const { data: profile } = await sb.from("profiles").select("full_name, email, avatar_path").eq("id", userId).maybeSingle();
  const [photo, unread] = await Promise.all([avatarUrl(sb, profile?.avatar_path), countUnread(sb, "couple")]);
  // Dev/testing: DEV_UNLOCK_ALL_ADDONS=true grants every add-on (never on Vercel Production).
  if (devUnlockAll()) {
    const project = await getProject(sb, userId);
    if (project) await ensureDevAddons(supabaseAdmin, project.id);
  }
  // Which add-ons this wedding has (RLS: their own). Expired ones stay readable, so they aren't locked.
  const { data: owned } = await sb.from("couple_addons").select("addon_key");
  const have = new Set((owned ?? []).map((o) => o.addon_key as string));
  // Vendors' review requests: the link only appears while some are waiting.
  const { count: reviewsWaiting } = await sb
    .from("review_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "sent")
    .gt("expires_at", new Date().toISOString());
  const links = [
    ...PLANNING,
    ...(reviewsWaiting ? [{ href: "/client/dashboard/reviews", label: `Reviews (${reviewsWaiting})`, icon: "star" as const }] : []),
    {
      href: "/client/dashboard/add-ons",
      label: "Add-ons",
      icon: "sparkles" as const,
      children: [
        ...ADDON_LINKS.map((l) => ({ href: l.href, label: l.label, icon: l.icon, locked: !have.has(l.key) })),
        { href: "/client/dashboard/add-ons", label: "Shop add-ons", icon: "bag" as const },
      ],
    },
  ];
  return (
    <DashboardShell
      links={links}
      help="couple"
      header={
        <DashboardHeader
          name={profile?.full_name ?? null}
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
        <RoleNotice role="couple" />
      </Suspense>
      {children}
    </DashboardShell>
  );
}
