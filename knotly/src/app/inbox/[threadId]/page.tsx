// src/app/inbox/[threadId]/page.tsx — one conversation, oldest first, with a reply box.
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { getViewer, loadMailbox, loadThread } from "@/lib/mailbox";
import { supabaseAdmin } from "@/lib/supabase/admin";
import MailShell from "@/components/inbox/MailShell";
import { mailCounts } from "@/lib/mail-threads";
import { DraftReview, MarkRead, ReplyBox } from "@/components/inbox/ThreadActions";
import EstimateCard from "@/components/inbox/EstimateCard";
import { loadThreadEstimates, loadThreadUnlock, lockedReplyNotice, type CoupleContact, type VendorContact } from "@/lib/estimates";
import CouplePhone from "@/components/vendor/CouplePhone";
import { formatPhone } from "@/lib/phone";
import { agentLabel } from "@/lib/public-chat";
import VendorTimelineCard from "@/components/timeline/VendorTimelineCard";
import type { SharedTimeline } from "@/lib/timeline";
import VendorShotListCard from "@/components/shot-list/VendorShotListCard";
import type { SharedShotList } from "@/lib/shot-list";
import { signedUrls } from "@/lib/storage";

const AGENT = new Set(["couple_agent", "vendor_agent"]);

export default async function ThreadPage(props: PageProps<"/inbox/[threadId]">) {
  const { threadId } = await props.params;

  const sb = await supabaseServer();
  const viewer = await getViewer(sb);
  if (!viewer) redirect("/signin");

  const [messages, all, estimates, unlock] = await Promise.all([
    loadThread(sb, viewer.side, threadId),
    loadMailbox(sb, viewer.side),
    loadThreadEstimates(sb, viewer.side, threadId),
    loadThreadUnlock(sb, threadId),
  ]);
  const estimateById = new Map(estimates.map((e) => [e.id, e]));
  // Estimates not attached to any message still get shown, after the conversation.
  const attached = new Set(messages.map((m) => m.quoteId).filter(Boolean));
  const loose = estimates.filter((e) => !attached.has(e.id));
  if (messages.length === 0) notFound(); // not theirs, or nothing visible yet

  const counterpart = messages[0].counterpart;
  // The vendor's assistant speaks under the name the vendor gave it ("Maya · AI assistant for …").
  const agentName = viewer.side === "couple" ? await vendorAgentName(sb, threadId) : null;
  const subject = messages.find((m) => m.status === "sent")?.subject ?? messages[0].subject;
  // The couple's wedding-day timeline, once they've added this vendor to it (null otherwise).
  const timeline =
    viewer.side === "vendor" ? ((await sb.rpc("vendor_timeline", { p_thread: threadId })).data as SharedTimeline | null) : null;
  // The couple's photo shot list, once they've shared it with this photographer/videographer.
  const shotList =
    viewer.side === "vendor" ? ((await sb.rpc("vendor_shot_list", { p_thread: threadId })).data as SharedShotList | null) : null;
  // Which partner wrote each couple message (both partners share the couple side). Names via the
  // service role, limited to the authors of this thread's couple messages.
  const { data: authorRows } = await sb
    .from("messages")
    .select("id, author_id, sender")
    .eq("thread_id", threadId)
    .in("sender", ["couple", "couple_agent"]);
  const rows = (authorRows ?? []) as { id: string; author_id: string | null; sender: string }[];
  const authorOf = new Map(rows.filter((r) => r.sender === "couple" && r.author_id).map((r) => [r.id, r.author_id!]));
  // Avatars: the couple-side author of each message (falling back to the project owner), and the
  // vendor (vendors.id is their profile id). The thread is already proven visible to the viewer above.
  const avatarAuthorOf = new Map(rows.filter((r) => r.author_id).map((r) => [r.id, r.author_id!]));
  const { data: threadRow } = await supabaseAdmin
    .from("threads")
    .select("vendor_id, couple_projects(couple_id)")
    .eq("id", threadId)
    .maybeSingle();
  const vendorId = (threadRow?.vendor_id as string | undefined) ?? null;
  const cp = threadRow?.couple_projects as { couple_id: string } | { couple_id: string }[] | null | undefined;
  const coupleOwnerId = (Array.isArray(cp) ? cp[0]?.couple_id : cp?.couple_id) ?? null;
  const profileIds = [
    ...new Set([...avatarAuthorOf.values(), vendorId, coupleOwnerId, viewer.id].filter((x): x is string => !!x)),
  ];
  const { data: authorProfiles } = profileIds.length
    ? await supabaseAdmin.from("profiles").select("id, full_name, email, avatar_path").in("id", profileIds)
    : { data: [] };
  const profiles = (authorProfiles ?? []) as { id: string; full_name: string | null; email: string | null; avatar_path: string | null }[];
  const firstName = new Map(
    profiles.map((p) => [p.id, (p.full_name?.trim().split(/\s+/)[0] || p.email?.split("@")[0] || "").slice(0, 40)])
  );
  const photoPaths = profiles.map((p) => p.avatar_path).filter((x): x is string => !!x);
  const photoByPath = await signedUrls("avatars", photoPaths, 3600).catch(() => new Map<string, string>());
  const photoOf = new Map(profiles.map((p) => [p.id, p.avatar_path ? photoByPath.get(p.avatar_path) ?? null : null]));
  const avatarFor = (m: { id: string; sender: string; from: string }, label: string) => {
    if (m.from === "system") return { url: null, initial: "K" };
    const pid = m.from === "vendor" ? vendorId : avatarAuthorOf.get(m.id) ?? coupleOwnerId;
    const fallback = label === "You" ? firstName.get(viewer.id) || label : label;
    return { url: (pid && photoOf.get(pid)) || null, initial: fallback.trim().charAt(0).toUpperCase() || "?" };
  };
  const coupleAuthor = (messageId: string) => {
    const a = authorOf.get(messageId);
    return a ? { me: a === viewer.id, name: firstName.get(a) || null } : null;
  };

  return (
    <MailShell counts={mailCounts(all)}>
      <MarkRead threadId={threadId} hasNew={messages.some((m) => m.isNew)} />
      <h1 className="font-display text-xl font-semibold">{subject ?? "Conversation"}</h1>
      <p className="mb-4 text-sm text-gray-500">With {counterpart}</p>
      {viewer.side === "couple" && unlock.contact && <VendorContactCard contact={unlock.contact} />}
      {viewer.side === "vendor" && unlock.coupleContact && <CoupleContactCard contact={unlock.coupleContact} />}
      {timeline && <VendorTimelineCard t={timeline} threadId={threadId} />}
      {shotList && <VendorShotListCard list={shotList} threadId={threadId} />}

      <ol className="space-y-3">
        {messages.map((m) => {
          const mine = m.from === viewer.side;
          const draft = m.status === "pending_approval";
          if (draft && mine)
            return (
              <li key={m.id}>
                <DraftReview
                  id={m.id}
                  to={counterpart}
                  subject={m.subject}
                  body={m.body}
                  warnings={m.warnings}
                  draftedAt={m.createdAt}
                />
              </li>
            );
          const who = m.sender === "couple" ? coupleAuthor(m.id) : null;
          const label = mine
            ? who && !who.me && who.name
              ? who.name // your partner wrote it
              : "You"
            : who?.name
              ? `${who.name} · ${counterpart}`
              : (m.sender === "vendor_agent" || m.autoReply) && agentName
                ? agentLabel(agentName, counterpart)
                : counterpart;
          return (
            <li
              key={m.id}
              className={`rounded-xl border p-4 ${
                draft
                  ? "border-dashed border-amber-300 bg-amber-50/50"
                  : mine
                    ? "border-gray-200 bg-gray-50"
                    : "border-gray-200"
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2 font-medium">
                  <Avatar {...avatarFor(m, label)} />
                  <span>
                    {label}
                    {AGENT.has(m.sender) && !(m.sender === "vendor_agent" && agentName && !mine) && (
                      <span className="font-normal text-gray-500"> · written with Knotly assistant</span>
                    )}
                    {m.autoReply && <span className="font-normal text-gray-500"> · automatic reply</span>}
                    {draft && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">Draft — not sent</span>}
                    {m.isNew && <span className="ml-2 rounded-lg bg-cyan-700 font-semibold hover:bg-cyan-800 px-2 py-0.5 text-xs text-white">New</span>}
                  </span>
                </span>
                <time dateTime={m.createdAt} className="text-xs text-gray-500">
                  {new Date(m.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" })}
                </time>
              </div>
              {m.subject && <p className="mb-1 font-medium">{m.subject}</p>}
              <p className="whitespace-pre-wrap text-sm">{m.body}</p>
              {!draft && m.quoteId && estimateById.has(m.quoteId) && (
                <EstimateCard estimate={estimateById.get(m.quoteId)!} side={viewer.side} />
              )}
            </li>
          );
        })}
      </ol>
      {loose.map((e) => (
        <EstimateCard key={e.id} estimate={e} side={viewer.side} />
      ))}

      {messages.some((m) => m.status === "sent") &&
        (unlock.messagingOpen ? (
          <div className="mt-6">
            <ReplyBox threadId={threadId} to={counterpart} />
          </div>
        ) : (
          <p className="mt-6 rounded-xl border border-dashed border-gray-300 p-4 text-sm text-gray-600">
            {lockedReplyNotice(viewer.side)}
          </p>
        ))}
    </MailShell>
  );
}

// Sender photo beside each message, or their first initial when there's no photo.
function Avatar({ url, initial }: { url: string | null; initial: string }) {
  return (
    <span className="flex size-8 flex-none items-center justify-center overflow-hidden rounded-full bg-cyan-100 text-xs font-semibold text-cyan-800 ring-1 ring-gray-900/10">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, already small
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </span>
  );
}

// Shown to the couple once they've opened one of this vendor's estimates.
function VendorContactCard({ contact }: { contact: VendorContact }) {
  // Only http(s) links: the stored website is any URL the vendor typed (never javascript:).
  const site = contact.website && /^https?:\/\//i.test(contact.website) ? contact.website : null;
  const web = site?.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  const ig = contact.instagram?.replace(/^@/, "");
  return (
    <section aria-label={`Contact ${contact.businessName}`} className="mb-4 rounded-xl border border-gray-200 bg-white p-4 text-sm">
      <p className="mb-2 font-medium text-gray-900">Contact {contact.businessName}</p>
      <ul className="space-y-1 text-gray-700">
        {contact.phone && (
          <li>
            Phone: <a className="text-cyan-700 underline" href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{formatPhone(contact.phone)}</a>
          </li>
        )}
        {contact.email && (
          <li>
            Email: <a className="text-cyan-700 underline" href={`mailto:${contact.email}`}>{contact.email}</a>
          </li>
        )}
        {site && web && (
          <li>
            Website:{" "}
            <a className="text-cyan-700 underline" href={site} target="_blank" rel="noopener noreferrer nofollow">
              {web}
            </a>
          </li>
        )}
        {ig && (
          <li>
            Instagram:{" "}
            <a className="text-cyan-700 underline" href={`https://instagram.com/${encodeURIComponent(ig)}`} target="_blank" rel="noopener noreferrer nofollow">
              @{ig}
            </a>
          </li>
        )}
        <li>
          <a className="text-cyan-700 underline" href={`/vendors/${contact.vendorId}`}>
            See their profile and portfolio
          </a>
        </li>
      </ul>
    </section>
  );
}

// Shown to the vendor once the couple has opened their estimate (lead-contact-reveal-spec.md).
function CoupleContactCard({ contact }: { contact: CoupleContact }) {
  if (!contact.phone && !contact.email) return null;
  return (
    <section aria-label="Couple's contact details" className="mb-4 rounded-xl border border-gray-200 bg-white p-4 text-sm">
      <p className="mb-2 font-medium text-gray-900">Contact {contact.name || "the couple"}</p>
      <ul className="space-y-1 text-gray-700">
        {contact.phone && (
          <li className="flex gap-2">
            Phone: <CouplePhone phone={contact.phone} noText={contact.noText} noCall={contact.noCall} />
          </li>
        )}
        {contact.email && (
          <li>
            Email: <a className="text-cyan-700 underline" href={`mailto:${contact.email}`}>{contact.email}</a>
          </li>
        )}
      </ul>
    </section>
  );
}

async function vendorAgentName(sb: Awaited<ReturnType<typeof supabaseServer>>, threadId: string) {
  const { data: t } = await sb.from("threads").select("vendor_id").eq("id", threadId).maybeSingle();
  if (!t) return null;
  const { data } = await sb.rpc("vendor_agent_name", { v: t.vendor_id });
  return typeof data === "string" && data.trim() ? data.trim() : null;
}
