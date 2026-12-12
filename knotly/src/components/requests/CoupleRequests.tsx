// src/components/requests/CoupleRequests.tsx — the couple's direct requests on Our Wedding
// (client-direct-request-spec.md §1, §5, §6): status, the vendor's questions and custom package,
// decline reasons, new offers after a price decline, withdraw. Confirms use useConfirm (no browser popups).
"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonClasses, fieldClasses, hintClasses, panelClasses } from "@/components/ui/fields";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { categoryLabel } from "@/lib/categories";
import { dollars } from "@/lib/direct-requests";
import { DECLINE_REASON_LABELS, STATUS_LABEL, isOpen, type CoupleRequestCard } from "@/lib/actions/direct-requests";
import { reofferAction, requestMessageAction, respondProposalAction, withdrawRequestAction } from "@/app/client/dashboard/requests/actions";

const fmtDate = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const tone: Record<string, string> = {
  accepted: "bg-emerald-50 text-emerald-800",
  declined: "bg-red-50 text-red-800",
  expired: "bg-gray-100 text-gray-700",
  withdrawn: "bg-gray-100 text-gray-700",
};

export default function CoupleRequests({ cards, msgLimit }: { cards: CoupleRequestCard[]; msgLimit: number }) {
  if (!cards.length) return null;
  return (
    <section id="requests" aria-labelledby="requests-h" className="mt-10 space-y-4">
      <h2 id="requests-h" className="text-xl font-semibold tracking-tight">
        Your requests
      </h2>
      {cards.map((c) => (
        <RequestCard key={c.id} card={c} msgLimit={msgLimit} />
      ))}
    </section>
  );
}

function RequestCard({ card: c, msgLimit }: { card: CoupleRequestCard; msgLimit: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const [newOffer, setNewOffer] = useState("");
  const [confirm, confirmDialog] = useConfirm();
  const open = isOpen(c.status);
  const myMessages = c.messages.filter((m) => m.sender === "couple").length;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Something went wrong.");
      else router.refresh();
    });

  async function withdraw() {
    if (!(await confirm({ title: `Withdraw your request to ${c.vendor.name}?`, message: "You can send a new request later.", confirmLabel: "Withdraw", tone: "danger" }))) return;
    run(() => withdrawRequestAction(c.id));
  }

  async function acceptPackage() {
    if (!c.proposal) return;
    const ok = await confirm({
      title: `Accept ${c.vendor.name}'s package?`,
      message: `${dollars(c.proposal.price)}. You'll be connected and can message each other directly.`,
      confirmLabel: "Accept and connect",
    });
    if (ok) run(() => respondProposalAction(c.proposal!.id, true, c.id));
  }

  const terms = [
    c.packageName && `Package: ${c.packageName}`,
    c.hours != null && `${c.hours} hrs`,
    c.offer != null && `Offer ${dollars(c.offer)}`,
  ].filter(Boolean);

  return (
    <article className={`${panelClasses} space-y-3 p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-cyan-700 uppercase">{categoryLabel(c.vendor.category)}</p>
          <h3 className="text-lg font-semibold">{c.vendor.name}</h3>
          <p className="text-sm text-gray-600">
            {fmtDate(c.eventDate)}
            {terms.length ? ` · ${terms.join(" · ")}` : ""}
            {c.reofferNumber > 0 ? ` · New offer ${c.reofferNumber}` : ""}
          </p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tone[c.status] ?? "bg-cyan-50 text-cyan-800"}`}>{STATUS_LABEL[c.status]}</span>
      </div>

      {c.status === "sent" && <p className="text-sm text-gray-600">Waiting for {c.vendor.name}. Requests expire if there&apos;s no answer by {fmtDate(c.expiresAt)}.</p>}

      {c.messages.length > 0 && (
        <ul className="space-y-2">
          {c.messages.map((m) => (
            <li key={m.id} className={`rounded-lg p-3 text-sm ${m.sender === "couple" ? "bg-gray-50" : "bg-cyan-50"}`}>
              <span className="font-semibold">{m.sender === "couple" ? "You" : c.vendor.name}: </span>
              {m.body}
            </li>
          ))}
        </ul>
      )}

      {c.proposal && open && (
        <div className="rounded-xl border border-cyan-200 bg-cyan-50/50 p-4">
          <p className="font-semibold">
            Custom package: {dollars(c.proposal.price)}
            {c.proposal.hours ? ` · ${c.proposal.hours} hrs` : ""}
          </p>
          {c.proposal.deliverables.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm text-gray-700">
              {c.proposal.deliverables.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
          {c.proposal.addons.length > 0 && <p className="mt-2 text-sm text-gray-700">Add-ons: {c.proposal.addons.join(", ")}</p>}
          <p className={hintClasses}>Valid until {fmtDate(c.proposal.validUntil)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={acceptPackage} className={buttonClasses("primary", "sm")}>
              Accept package
            </button>
            <button type="button" disabled={pending} onClick={() => run(() => respondProposalAction(c.proposal!.id, false))} className={buttonClasses("outline", "sm")}>
              Decline package
            </button>
          </div>
        </div>
      )}

      {open && myMessages < msgLimit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (reply.trim()) run(async () => {
              const r = await requestMessageAction(c.id, reply);
              if (r.ok) setReply("");
              return r;
            });
          }}
          className="flex gap-2"
        >
          <input
            aria-label={`Message ${c.vendor.name}`}
            placeholder="Ask or answer a question"
            maxLength={500}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            className={fieldClasses}
          />
          <button type="submit" disabled={pending || !reply.trim()} className={buttonClasses("secondary", "sm")}>
            Send
          </button>
        </form>
      )}

      {c.status === "declined" && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-900">
          <p>
            {c.vendor.name} declined: {DECLINE_REASON_LABELS[c.declineReason ?? ""] ?? "No reason given"}
            {c.declineReason === "price" && c.vendor.startingPrice != null ? ` (packages start at ${dollars(c.vendor.startingPrice)})` : ""}.
          </p>
          {c.declineNote && <p className="mt-1">“{c.declineNote}”</p>}
        </div>
      )}

      {c.status === "declined" && c.declineReason === "price" && c.newOffersLeft > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = Math.round(Number(newOffer.replace(/[$,\s]/g, "")));
            if (!Number.isFinite(n) || n <= 0) return setError("Enter your new offer in whole dollars.");
            if (c.offer != null && n <= c.offer) return setError(`Your new offer needs to be higher than ${dollars(c.offer)}.`);
            run(() => reofferAction({ requestId: c.id, offer: n }));
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input aria-label="New offer (USD)" inputMode="numeric" placeholder="New offer" value={newOffer} onChange={(e) => setNewOffer(e.target.value)} className={`${fieldClasses} max-w-40`} />
          <button type="submit" disabled={pending} className={buttonClasses("primary", "sm")}>
            Send a new offer ({c.newOffersLeft} left)
          </button>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3 text-sm">
        {c.status === "accepted" && c.threadId && (
          <Link href={`/inbox/${c.threadId}`} className={buttonClasses("primary", "sm")}>
            Message {c.vendor.name}
          </Link>
        )}
        {(c.status === "declined" || c.status === "expired" || c.status === "withdrawn") && (
          <Link href={`/client/dashboard/our-wedding?need=${encodeURIComponent(c.vendor.category)}`} className="text-cyan-700 underline">
            Get estimates from other vendors
          </Link>
        )}
        {open && (
          <button type="button" disabled={pending} onClick={withdraw} className="text-gray-600 underline">
            Withdraw request
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {confirmDialog}
    </article>
  );
}
