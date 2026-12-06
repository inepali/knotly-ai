// src/components/vendor/ReadinessCard.tsx — "You're N% ready for launch" (phased-launch-spec.md §7a).
// Server component: loads the facts with the vendor's own client (RLS) and lists what's left.
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { panelClasses } from "@/components/ui/fields";
import { readinessItems, readinessPercent, type ReadinessFacts } from "@/lib/readiness";

const count = (r: { count: number | null }) => r.count ?? 0;

export async function loadReadiness(sb: SupabaseClient, userId: string): Promise<ReadinessFacts> {
  const head = { count: "exact" as const, head: true };
  const [vendor, profile, packages, photos, ready, faqs, agent, verification] = await Promise.all([
    sb
      .from("vendors")
      .select("business_name, category, metro_slug, bio, home_place_id, in_launch_area, verified_at")
      .eq("id", userId)
      .maybeSingle(),
    sb.from("profiles").select("avatar_path, email, phone_verified").eq("id", userId).maybeSingle(),
    sb.from("vendor_packages").select("id", head).eq("vendor_id", userId),
    sb.from("vendor_portfolio_images").select("id", head).eq("vendor_id", userId),
    sb.from("vendor_knowledge").select("id", head).eq("vendor_id", userId).neq("kind", "faq").eq("status", "ready"),
    sb.from("vendor_knowledge").select("id", head).eq("vendor_id", userId).eq("kind", "faq"),
    sb.from("vendor_agent_settings").select("agent_display_name").eq("vendor_id", userId).maybeSingle(),
    sb.from("vendor_verifications").select("call_status, submitted_at").eq("vendor_id", userId).maybeSingle(),
  ]);
  const v = vendor.data as Record<string, unknown> | null;
  const p = profile.data as { avatar_path?: string | null; email?: string | null; phone_verified?: boolean } | null;
  const ver = verification.data as { call_status?: string | null; submitted_at?: string | null } | null;
  return {
    businessName: (v?.business_name as string) ?? null,
    category: (v?.category as string) ?? null,
    metro: (v?.metro_slug as string) ?? null,
    bio: (v?.bio as string) ?? null,
    hasAvatar: !!p?.avatar_path,
    homeCitySet: !!v?.home_place_id,
    packages: count(packages),
    portfolioImages: count(photos),
    knowledgeReady: count(ready),
    faqs: count(faqs),
    agentNamed: !!(agent.data as { agent_display_name?: string | null } | null)?.agent_display_name?.trim(),
    // Signing up proves the email (code) or phone; a phone-only account shows phone_verified.
    contactVerified: !!p?.email || !!p?.phone_verified,
    verificationStarted: !!v?.verified_at || (!!ver && (ver.call_status !== "not_started" || !!ver.submitted_at)),
    outsideLaunchArea: v?.in_launch_area === false && !v?.verified_at,
  };
}

export default async function ReadinessCard({ sb, userId, couplesOpen }: { sb: SupabaseClient; userId: string; couplesOpen: boolean }) {
  const facts = await loadReadiness(sb, userId);
  const items = readinessItems(facts);
  const pct = readinessPercent(items);
  if (pct >= 100) return null; // nothing left to do
  const todo = items.filter((i) => !i.done);
  return (
    <section className={`${panelClasses} mb-8 p-5`} aria-labelledby="readiness-title">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="readiness-title" className="text-lg font-semibold">
          {couplesOpen ? "Complete your profile to win more leads" : `You're ${pct}% ready for launch`}
        </h2>
        <span className="text-sm font-semibold text-cyan-700">{pct}%</span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-cyan-500" style={{ width: `${pct}%` }} />
      </div>
      {!couplesOpen && (
        <p className="mt-3 text-sm text-gray-600">Couples open on Knotly soon. Vendors with a complete profile are ready for the first leads.</p>
      )}
      {facts.outsideLaunchArea && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Your page isn&apos;t listed in Carolinas search yet, and you can&apos;t answer couples until Knotly verifies your Carolinas work.
        </p>
      )}
      <ul className="mt-4 space-y-2 text-sm">
        {todo.map((i) => (
          <li key={i.key} className="flex flex-wrap items-baseline justify-between gap-2">
            <span>
              <span aria-hidden className="mr-2 text-gray-300">○</span>
              <span className="font-medium text-gray-900">{i.label}</span>
              <span className="text-gray-500"> · {i.hint}</span>
            </span>
            <Link href={i.href} className="text-cyan-700 underline">
              Finish
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
