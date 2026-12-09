// Agent Settings: how independently your agent works, the rules it follows, and how it's doing.
import { requireVendor } from "@/lib/vendor-session";
import { getAgentStats, listRules } from "@/lib/actions/vendor-agent-settings";
import AgentSettings, { type RuleRow } from "@/components/dashboard/AgentSettings";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { vendorPath } from "@/lib/vendor-seo";
import WebsiteAssistantCard, { type WebsiteAssistantProps } from "@/components/dashboard/WebsiteAssistantCard";
import { embedSnippet } from "@/lib/widget";
import { requestSiteUrl } from "@/lib/site";

// Website Assistant add-on: price, trial (one per vendor), subscription and widget settings.
async function websiteAssistant(
  sb: Awaited<ReturnType<typeof requireVendor>>["sb"],
  userId: string,
  notice: string | undefined
): Promise<WebsiteAssistantProps> {
  const [{ data: pricing }, { data: subs }, { data: widget }, { data: free }] = await Promise.all([
    sb.rpc("vendor_pricing", { p_vendor: userId }),
    sb.from("vendor_subscriptions")
      .select("status, trial_end, current_period_end, cancel_at_period_end")
      .eq("vendor_id", userId).eq("product", "website_assistant").order("updated_at", { ascending: false }),
    sb.from("vendor_widgets")
      .select("key, allowed_domains, color, position, greeting, last_seen_at, last_seen_domain")
      .eq("vendor_id", userId).maybeSingle(),
    sb.rpc("website_assistant_free"),
  ]);
  const price = (Array.isArray(pricing) ? pricing[0] : pricing) as
    | { website_assistant_cents: number; website_assistant_trial_days: number; ai_included_widget_replies: number }
    | null;
  const rows = (subs ?? []) as { status: string; trial_end: string | null; current_period_end: string | null; cancel_at_period_end: boolean }[];
  const current = rows.find((r) => ["active", "trialing", "past_due"].includes(r.status)) ?? rows[0] ?? null;
  const cents = price?.website_assistant_cents ?? 1900;
  return {
    priceLabel: `$${cents % 100 ? (cents / 100).toFixed(2) : cents / 100}/month`,
    trialDays: rows.length ? 0 : (price?.website_assistant_trial_days ?? 14),
    includedReplies: price?.ai_included_widget_replies ?? 1000,
    freeLaunch: free === true,
    subscription: current && {
      status: current.status,
      trialEnd: current.trial_end,
      periodEnd: current.current_period_end,
      cancelAtPeriodEnd: current.cancel_at_period_end,
    },
    widget: widget && {
      key: widget.key,
      domains: widget.allowed_domains ?? [],
      color: widget.color,
      position: widget.position,
      greeting: widget.greeting,
      lastSeenAt: widget.last_seen_at,
      lastSeenDomain: widget.last_seen_domain,
    },
    snippet: widget ? embedSnippet(await requestSiteUrl(), widget.key) : null,
    notice: notice === "started" || notice === "canceled" ? notice : null,
  };
}

// Chats and leads from the public page since the 1st of this month.
async function chatStats(sb: Awaited<ReturnType<typeof requireVendor>>["sb"], userId: string) {
  const since = new Date();
  since.setUTCDate(1);
  since.setUTCHours(0, 0, 0, 0);
  const [{ count: chats }, { data: leads }, { data: vendor }] = await Promise.all([
    // Visitors' chats aren't readable by the vendor directly (RLS); counting them is server-side only.
    supabaseAdmin.from("vendor_chat_sessions").select("id", { count: "exact", head: true }).eq("vendor_id", userId).gte("created_at", since.toISOString()),
    sb.rpc("vendor_page_leads", { p_limit: 200 }),
    sb.from("vendors").select("business_name, slug, category, metro_slug, published").eq("id", userId).maybeSingle(),
  ]);
  const leadsThisMonth = ((leads ?? []) as { created_at: string }[]).filter((l) => l.created_at >= since.toISOString()).length;
  return { chats: chats ?? 0, leadsThisMonth, vendor };
}

export default async function AgentPage({ searchParams }: PageProps<"/vendor/dashboard/agent">) {
  const { sb, userId } = await requireVendor();
  const { website } = await searchParams;
  const [rules, stats, chat, site] = await Promise.all([
    listRules(sb, userId),
    getAgentStats(sb, userId),
    chatStats(sb, userId),
    websiteAssistant(sb, userId, typeof website === "string" ? website : undefined),
  ]);
  const r = rules.ok ? rules.data : { rules: [], settings: null };
  const s = stats.ok ? stats.data : null;

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Agent Settings</h1>
      <p className="mt-1 text-sm text-gray-600">
        Your agent answers couples for you within the limits you set here. Anything outside them comes to Leads.
      </p>
      <AgentSettings
        level={r.settings?.autonomy_level ?? 0}
        autonomyLock={s?.autonomyLock ?? null}
        rules={(r.rules ?? []) as RuleRow[]}
        notes={r.settings?.agent_custom_instructions ?? null}
        notesUpdatedAt={r.settings?.agent_custom_instructions_updated_at ?? null}
        identity={{
          name: r.settings?.agent_display_name ?? null,
          enabled: r.settings?.public_chat_enabled ?? true,
          businessName: chat.vendor?.business_name ?? "your business",
          publicPath: chat.vendor?.published ? vendorPath(chat.vendor) : null,
          chatsThisMonth: chat.chats,
          leadsThisMonth: chat.leadsThisMonth,
        }}
        stats={
          s && {
            sentAlone: s.sent_alone ?? 0,
            escalated: s.escalated ?? 0,
            approvedAsIs: s.approved_as_is ?? 0,
            changedByHuman: s.changed_by_human ?? 0,
            approvalRate: s.approvalRate,
            suggestion: s.suggestion,
          }
        }
      />
      <WebsiteAssistantCard {...site} />
    </div>
  );
}
