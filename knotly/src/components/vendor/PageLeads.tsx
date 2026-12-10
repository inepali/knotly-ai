// src/components/vendor/PageLeads.tsx — leads from the "Talk to …" chat on the vendor's public page.
// Locked leads (the balance couldn't cover the lead fee) hide contact details until a reload.
"use client";
import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { panelClasses, buttonClasses } from "@/components/ui/fields";
import { useAction } from "@/components/dashboard/useAction";
import { decideOutOfAreaLeadAction, pageLeadTranscriptAction, setPageLeadStatusAction } from "@/app/vendor/dashboard/actions";
import { DistanceChip } from "@/components/vendor/EscalationCard";
import type { PageLead } from "@/lib/page-leads";
import { usd } from "@/lib/lead-fee";

const STATUS: Record<PageLead["status"], { label: string; tone: string }> = {
  locked: { label: "Locked", tone: "bg-amber-100 text-amber-900" },
  held: { label: "Waiting for verification · not charged", tone: "bg-amber-100 text-amber-900" },
  flagged: { label: "Unverified · free", tone: "bg-gray-100 text-gray-700" },
  new: { label: "New", tone: "bg-cyan-100 text-cyan-900" },
  contacted: { label: "Contacted", tone: "bg-violet-100 text-violet-900" },
  converted: { label: "Booked", tone: "bg-emerald-100 text-emerald-900" },
  spam: { label: "Spam", tone: "bg-red-100 text-red-900" },
  out_of_area: { label: "Out of area · not charged", tone: "bg-amber-100 text-amber-900" },
  passed: { label: "Passed · free", tone: "bg-gray-100 text-gray-600" },
};

type AreaFilter = "all" | "in" | "out";

const fmtDate = (d: string | null) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "Date not set";

export default function PageLeads({
  leads: all,
  agentName,
  leadFeeCents = null,
}: {
  leads: PageLead[];
  agentName: string;
  /** The vendor's current lead fee (Admin → Pricing); null when unknown. */
  leadFeeCents?: number | null;
}) {
  const [filter, setFilter] = useState<AreaFilter>("all");
  if (!all.length) return null;
  const locked = all.filter((l) => l.status === "locked").length;
  const waiting = all.filter((l) => l.status === "out_of_area").length;
  const held = all.filter((l) => l.status === "held").length;
  const leads = all.filter((l) => filter === "all" || (filter === "out" ? l.in_area === false : l.in_area !== false));
  return (
    <section id="page-leads" className="mt-10">
      <h2 className="text-lg font-semibold">Leads from your page ({leads.length})</h2>
      <p className="mt-1 text-sm text-gray-600">Couples who chatted with {agentName} on your public page and sent their details.</p>
      {locked > 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {locked} lead{locked === 1 ? " is" : "s are"} waiting: your balance is under the lead fee.{" "}
          <Link href="/vendor/dashboard/account" className="font-semibold underline">
            Reload to see {locked === 1 ? "it" : "them"} →
          </Link>
        </p>
      )}
      {held > 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {held} lead{held === 1 ? " is" : "s are"} waiting for your verification. Nothing is charged until you&apos;re Verified.{" "}
          <Link href="/vendor/dashboard/account#verification" className="font-semibold underline">
            Finish verification →
          </Link>
        </p>
      )}
      {waiting > 0 && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {waiting} out-of-area lead{waiting === 1 ? "" : "s"} to decide on. Nothing is charged unless you unlock.
        </p>
      )}
      <div className="mt-3 flex gap-1 text-xs" role="group" aria-label="Filter by distance">
        {(
          [
            ["all", "All"],
            ["in", "In area"],
            ["out", "Out of area"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={clsx(
              "rounded-full border px-3 py-1",
              filter === k ? "border-cyan-700 bg-cyan-700 text-white" : "border-gray-300 text-gray-700 hover:border-gray-400"
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <ul className="mt-3 space-y-3">
        {!leads.length && <li className="text-sm text-gray-500">No leads here.</li>}
        {leads.map((l) => (
          <LeadRow key={l.id} lead={l} agentName={agentName} leadFeeCents={leadFeeCents} />
        ))}
      </ul>
    </section>
  );
}

function LeadRow({ lead: l, agentName, leadFeeCents }: { lead: PageLead; agentName: string; leadFeeCents: number | null }) {
  const act = useAction();
  const [chat, setChat] = useState<{ role: string; body: string }[] | null>(null);
  const [chatError, setChatError] = useState("");
  const s = STATUS[l.status];
  const isLocked = l.status === "locked";
  const outOfArea = l.status === "out_of_area";
  const isHeld = l.status === "held";
  const hidden = isLocked || isHeld || outOfArea || l.status === "passed";

  async function toggleChat() {
    if (chat) return setChat(null);
    const r = await pageLeadTranscriptAction(l.id);
    if (r.ok) setChat(r.messages);
    else setChatError(r.error);
  }

  return (
    <li className={`${panelClasses} p-4 text-sm`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">
            {hidden ? "A couple" : l.name} · {fmtDate(l.wedding_date)}
          </p>
          <p className="text-xs text-gray-500">
            {new Date(l.created_at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
            {l.fee_cents ? ` · $${(l.fee_cents / 100).toFixed(2)}` : " · free"}
            {l.couple_signed_up && " · has a Knotly account"}
          </p>
          {(l.location_label || l.distance_miles != null) && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-600">
              {l.location_label && <span>📍 {l.location_label}</span>}
              {l.distance_miles != null && <DistanceChip miles={Number(l.distance_miles)} inArea={l.in_area !== false} />}
            </p>
          )}
          {!l.location_label && l.distance_miles == null && <p className="mt-1 text-xs text-gray-500">Location not given</p>}
        </div>
        <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium", s.tone)}>{s.label}</span>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-gray-800">&ldquo;{l.need}&rdquo;</p>

      {outOfArea ? (
        <div className="mt-2 space-y-2">
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-950">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="mr-1 inline size-4 -translate-y-px"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg><strong>Outside your primary area</strong>
            {l.distance_miles != null ? ` (${Math.round(Number(l.distance_miles))} mi)` : ""}. Nothing has been charged. Unlock to see
            their details, or pass for free.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={act.pending}
              onClick={() =>
                act.run(
                  () => decideOutOfAreaLeadAction({ id: l.id, unlock: true }),
                  undefined,
                  (r) => ("status" in r && r.status === "locked" ? "Unlocked. Reload your balance to see their details." : "Unlocked.")
                )
              }
              className={buttonClasses("primary", "sm")}
            >
              {leadFeeCents != null ? `Unlock for ${usd(leadFeeCents)}` : "Unlock"}
            </button>
            <button
              type="button"
              disabled={act.pending}
              onClick={() => act.run(() => decideOutOfAreaLeadAction({ id: l.id, unlock: false }), undefined, "Passed. No charge.")}
              className={buttonClasses("outline", "sm")}
            >
              Pass (free)
            </button>
          </div>
        </div>
      ) : l.status === "passed" ? (
        <p className="mt-2 text-gray-500">You passed on this one. It wasn&apos;t charged.</p>
      ) : isHeld ? (
        <p className="mt-2 text-gray-600">Finish verification to see their name, email and phone. Nothing has been charged yet.</p>
      ) : isLocked ? (
        <p className="mt-2 text-gray-600">Reload your balance to see their name, email and phone.</p>
      ) : (
        <>
          <ul className="mt-2 space-y-0.5 text-gray-700">
            {l.email && (
              <li>
                Email: <a className="text-cyan-700 underline" href={`mailto:${l.email}`}>{l.email}</a>
              </li>
            )}
            {l.phone && (
              <li>
                Phone: <a className="text-cyan-700 underline" href={`tel:${l.phone}`}>{l.phone}</a>
              </li>
            )}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {l.thread_id && (
              <Link href={`/inbox/${l.thread_id}`} className={buttonClasses("primary", "sm")}>
                Reply in Messages
              </Link>
            )}
            {(["contacted", "converted", "spam"] as const)
              .filter((st) => st !== l.status)
              .map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={act.pending}
                  onClick={() =>
                    act.run(
                      () => setPageLeadStatusAction({ id: l.id, status: st }),
                      undefined,
                      (r) =>
                        "creditedCents" in r && r.creditedCents
                          ? `Marked as spam. $${(r.creditedCents / 100).toFixed(2)} is back in your balance.`
                          : ""
                    )
                  }
                  className={buttonClasses("outline", "sm")}
                >
                  {st === "contacted" ? "Mark contacted" : st === "converted" ? "Mark booked" : "Spam"}
                </button>
              ))}
            <button type="button" onClick={toggleChat} className="text-cyan-700 underline">
              {chat ? "Hide chat" : `See the chat with ${agentName}`}
            </button>
          </div>
        </>
      )}
      {act.error && (
        <p role="alert" className="mt-2 text-red-600">
          {act.error}
        </p>
      )}
      {act.notice && (
        <p role="status" className="mt-2 text-emerald-700">
          {act.notice}
        </p>
      )}
      {chatError && <p className="mt-2 text-red-600">{chatError}</p>}
      {chat && (
        <ol className="mt-3 space-y-1.5 rounded-lg bg-gray-50 p-3 text-xs">
          {chat.map((m, i) => (
            <li key={i}>
              <span className="font-semibold">{m.role === "visitor" ? "Couple" : agentName}:</span> {m.body}
            </li>
          ))}
          {!chat.length && <li className="text-gray-500">They sent their details without chatting.</li>}
        </ol>
      )}
    </li>
  );
}
