// Leads (formerly "Needs You"): decisions your agent wants you to make, and posted projects you're answering by hand.
import Link from "next/link";
import { requireVendor } from "@/lib/vendor-session";
import EscalationCard, { type EscalationArea } from "@/components/vendor/EscalationCard";
import { serviceAreaOf } from "@/agent/vendor/context-area";
import { travelLines, TRAVEL_FEE_LABEL, ACCOMMODATION_LABEL } from "@/agent/vendor/pricing";
import { panelClasses, buttonClasses } from "@/components/ui/fields";
import PageLeads from "@/components/vendor/PageLeads";
import { listPageLeads } from "@/lib/page-leads";
import { supabaseAdmin } from "@/lib/supabase/admin";
import ReadinessCard from "@/components/vendor/ReadinessCard";
import { isPublicRelease } from "@/lib/release";
import CategoryChangedLeads from "@/components/vendor/CategoryChangedLeads";
import { pricingForVendor } from "@/lib/vendor-pricing";
import VendorRequests from "@/components/requests/VendorRequests";
import { loadVendorRequests } from "@/lib/actions/direct-requests-vendor";
import LeadBoard from "@/components/vendor/LeadBoard";
import { listLeadBoard } from "@/lib/lead-board";

type LeadThread = {
  id: string;
  created_at: string;
  messages: { body: string; sender: string; payload: { type?: string } | null; created_at: string }[];
};

export default async function NeedsYouPage() {
  const { sb, userId } = await requireVendor();
  // Leads from the public-page chat that waited for funds get paid for (and unlocked) once the
  // balance covers them: after a reload, the signup credit, or an admin credit.
  const { error: unlockError } = await supabaseAdmin.rpc("unlock_page_leads", { p_vendor: userId });
  if (unlockError) console.error("[leads] unlock page leads", unlockError.message);
  const [pageLeads, agentName, prices, board] = await Promise.all([
    listPageLeads(sb),
    sb.rpc("vendor_agent_name", { v: userId }).then((r) => (typeof r.data === "string" && r.data) || "your assistant"),
    pricingForVendor(userId), // the lead fee shown on Unlock / Send (Admin → Pricing)
    listLeadBoard(sb), // every lead, New or Prospect (lead-contact-reveal-spec.md)
  ]);
  if (!board.ok) console.error("[leads] lead board", board.error);
  const leadFeeCents = prices?.lead_fee_cents ?? null;

  // Direct requests: couples who asked for this vendor with their own terms (client-direct-request-spec.md §3).
  const [requests, { data: myPricing }] = await Promise.all([
    loadVendorRequests(sb, userId),
    sb.rpc("vendor_pricing", { p_vendor: userId }),
  ]);
  const pricingRow = (Array.isArray(myPricing) ? myPricing[0] : myPricing) as { direct_request_msg_limit?: number } | null;
  const requestMsgLimit = pricingRow?.direct_request_msg_limit ?? 0;

  // Leads left in the vendor's old category after a category change: read-only (vendor-category-lock-spec.md §5).
  const { data: changedRows } = await sb
    .from("threads")
    .select("id, created_at, category, messages(body, sender, payload, created_at)")
    .eq("origin", "post")
    .eq("status", "category_changed")
    .order("created_at", { ascending: false })
    .limit(50);
  const changedLeads = ((changedRows ?? []) as unknown as (LeadThread & { category: string | null })[]).map((t) => ({
    id: t.id,
    request: t.messages.find((m) => m.payload?.type === "project_post")?.body ?? "A couple posted their wedding.",
    category: t.category,
    at: t.created_at,
  }));
  const readOnly = new Set(changedLeads.map((l) => l.id));

  const { data: allItems } = await sb
    .from("escalations")
    .select("id, thread_id, reason, decision, total, status, created_at")
    .neq("status", "resolved")
    .order("created_at");
  const items = (allItems ?? []).filter((e) => !readOnly.has(e.thread_id));

  // Leads: posts where the agent isn't replying (paused), so the vendor answers by hand.
  // Locked: posts for a vendor based outside NC/SC who isn't Verified yet (phased launch): view only.
  const [{ data: msgs }, { data: leads }, { data: lockedRows }] = await Promise.all([
    // The couple's latest message for each escalation
    (items ?? []).length
      ? sb
          .from("messages")
          .select("thread_id, body, payload, sender, created_at")
          .in("thread_id", (items ?? []).map((e) => e.thread_id))
          .eq("status", "sent")
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    sb
      .from("threads")
      .select("id, created_at, messages(body, sender, payload, created_at)")
      .eq("origin", "post")
      .eq("vendor_agent_paused", true)
      .neq("status", "category_changed")
      .order("created_at", { ascending: false })
      .limit(50),
    sb
      .from("threads")
      .select("id, created_at, messages(body, sender, payload, created_at)")
      .eq("origin", "post")
      .eq("status", "locked")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  // How far each wedding is (vendor-service-area-spec.md), and the fees past primary coverage.
  const threadIds = (items ?? []).map((e) => e.thread_id);
  const [{ data: distances }, { data: origins }, { data: areaRow }] = await Promise.all([
    threadIds.length
      ? sb.from("thread_distances").select("thread_id, distance_miles, in_area, zone_label").in("thread_id", threadIds)
      : Promise.resolve({ data: [] }),
    threadIds.length ? sb.from("threads").select("id, origin").in("id", threadIds) : Promise.resolve({ data: [] }),
    sb
      .from("vendors")
      .select("service_radius_miles, extra_reach_miles, home_city_label, travel_fee_cents, accommodation_fee_cents, accommodation_after_miles")
      .eq("id", userId)
      .maybeSingle(),
  ]);
  const serviceArea = serviceAreaOf(areaRow);
  const areaFor = (threadId: string): EscalationArea | null => {
    const d = ((distances ?? []) as { thread_id: string; distance_miles: number | string; in_area: boolean; zone_label?: string | null }[]).find(
      (x) => x.thread_id === threadId
    );
    return d
      ? {
          miles: Number(d.distance_miles),
          inArea: d.in_area,
          primaryMiles: serviceArea.primaryMiles,
          reachMiles: serviceArea.reachMiles,
          homeCity: serviceArea.homeCity,
          zoneLabel: d.zone_label ?? null,
        }
      : null;
  };
  const feesFor = (a: EscalationArea | null) => {
    if (!a || a.inArea) return undefined;
    const lines = travelLines({ outOfArea: true, distanceMiles: a.miles, serviceArea });
    return {
      travel: lines.find((l) => l.label === TRAVEL_FEE_LABEL)?.amount ?? null,
      accommodation: lines.find((l) => l.label === ACCOMMODATION_LABEL)?.amount ?? null,
    };
  };
  const isPost = (threadId: string) =>
    ((origins ?? []) as { id: string; origin: string | null }[]).some((t) => t.id === threadId && t.origin === "post");

  const requestFor = (threadId: string) =>
    (msgs ?? []).find(
      (m) =>
        m.thread_id === threadId &&
        (m.sender === "couple" || m.sender === "couple_agent" || (m.payload as { type?: string } | null)?.type === "project_post")
    )?.body ?? "";

  const leadRows = ((leads ?? []) as unknown as LeadThread[]).map((t) => ({
    id: t.id,
    request: t.messages.find((m) => m.payload?.type === "project_post")?.body ?? "A couple posted their wedding.",
    at: t.created_at,
  }));

  const lockedLeads = ((lockedRows ?? []) as unknown as LeadThread[]).map((t) => ({
    id: t.id,
    request: t.messages.find((m) => m.payload?.type === "project_post")?.body ?? "A couple posted their wedding.",
    at: t.created_at,
  }));

  return (
    <div>
      <ReadinessCard sb={sb} userId={userId} couplesOpen={isPublicRelease()} />
      {lockedLeads.length > 0 && (
        <section className="mb-8 rounded-2xl bg-amber-50 p-5 ring-1 ring-amber-200">
          <h2 className="text-lg font-semibold text-amber-950">
            {lockedLeads.length} couple{lockedLeads.length === 1 ? " is" : "s are"} looking for you. Finish verification to respond.
          </h2>
          <p className="mt-1 text-sm text-amber-950">
            Your business is based outside North and South Carolina, so Knotly confirms your Carolinas work before you can send
            estimates or messages. Nothing is charged while you wait.{" "}
            <Link href="/vendor/dashboard/account#verification" className="font-semibold underline">
              Finish verification →
            </Link>
          </p>
          <ul className="mt-3 space-y-3">
            {lockedLeads.map((l) => (
              <li key={l.id} className={`${panelClasses} p-4 text-sm`}>
                <p className="text-xs font-medium text-amber-800">🔒 Verify to respond</p>
                <p className="mt-1 max-w-2xl text-gray-700">{l.request}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <CategoryChangedLeads leads={changedLeads} />
      <VendorRequests cards={requests} msgLimit={requestMsgLimit} />
      <h1 className="font-display text-2xl font-semibold tracking-tight">Leads</h1>
      <h2 className="mt-4 text-lg font-semibold">Needs your decision ({items?.length ?? 0})</h2>
      <p className="mt-1 text-sm text-gray-600">Things your agent wants you to decide.</p>

      <div className="mt-6 space-y-4">
        {!items?.length && (
          <p className={`${panelClasses} p-6 text-sm text-gray-600`}>
            {isPublicRelease()
              ? "All clear. Your agent is handling everything."
              : "No leads from couples yet. Couples join Knotly at public launch; chats from your public page show up below."}
          </p>
        )}
        {items?.map((e) => (
          <EscalationCard
            key={e.id}
            esc={e}
            coupleMessage={requestFor(e.thread_id)}
            area={areaFor(e.thread_id)}
            defaultFees={feesFor(areaFor(e.thread_id))}
            canPass={isPost(e.thread_id)}
            leadFeeCents={leadFeeCents}
          />
        ))}
      </div>

      <LeadBoard leads={board.ok ? board.data : []} />

      {leadRows.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold">Leads you&apos;re answering yourself ({leadRows.length})</h2>
          <p className="mt-1 text-sm text-gray-600">Couples who posted their wedding while your agent&apos;s auto-reply is off for that conversation.</p>
          <ul className="mt-3 space-y-3">
            {leadRows.map((l) => (
              <li key={l.id} className={`${panelClasses} flex flex-wrap items-center justify-between gap-3 p-4 text-sm`}>
                <p className="max-w-xl text-gray-700">{l.request}</p>
                <Link href={`/inbox/${l.id}`} className={buttonClasses("primary", "md")}>
                  Reply
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <PageLeads leads={pageLeads.ok ? pageLeads.data : []} agentName={agentName} leadFeeCents={leadFeeCents} />
    </div>
  );
}
