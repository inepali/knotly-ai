// src/components/requests/VendorRequests.tsx — direct requests on the vendor's Leads page
// (client-direct-request-spec.md §3–6): the couple's terms, helpers (date, offer vs package and
// market, time left, fee), and Accept / Ask a question / Send custom package / Decline.
// The fee shown is the one copied onto the request (Admin → Pricing), never a hard-coded amount.
"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonClasses, fieldClasses, hintClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { usd } from "@/lib/lead-fee";
import { dollars } from "@/lib/direct-requests";
import { DECLINE_REASON_LABELS, STATUS_LABEL } from "@/lib/actions/direct-requests";
import { DECLINE_REASONS, timeLeft, type VendorRequestCard } from "@/lib/actions/direct-requests-vendor";
import { acceptRequestAction, declineRequestAction, draftRequestAction, reportRequestSpamAction, sendProposalAction, vendorRequestMessageAction } from "@/app/vendor/dashboard/requests/actions";
import { SPAM_REASON_LABELS } from "@/lib/actions/spam";
import { SPAM_REASONS } from "@/contracts/db";

const fmtDate = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
const isoDay = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

export default function VendorRequests({ cards, msgLimit }: { cards: VendorRequestCard[]; msgLimit: number }) {
  if (!cards.length) return null;
  const open = cards.filter((c) => c.status === "sent" || c.status === "clarifying" || c.status === "proposed");
  const closed = cards.filter((c) => !open.includes(c));
  return (
    <section aria-labelledby="direct-requests" className="mb-10">
      <h2 id="direct-requests" className="text-lg font-semibold">
        Direct requests ({open.length})
      </h2>
      <p className="mt-1 text-sm text-gray-600">Couples who asked for you with their own terms. Accept, ask a question, send a custom package, or decline.</p>
      <div className="mt-4 space-y-4">
        {open.map((c) => (
          <OpenCard key={c.id} card={c} msgLimit={msgLimit} />
        ))}
      </div>
      {closed.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-gray-600">Closed requests ({closed.length})</summary>
          <ul className="mt-2 space-y-2">
            {closed.map((c) => (
              <ClosedRow key={c.id} card={c} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function OpenCard({ card: c, msgLimit }: { card: VendorRequestCard; msgLimit: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"none" | "ask" | "package" | "decline">("none");
  const [confirm, confirmDialog] = useConfirm();

  const [question, setQuestion] = useState("");
  const [price, setPrice] = useState(c.offer?.toString() ?? c.package?.price.toString() ?? "");
  const [hours, setHours] = useState(c.hours?.toString() ?? "");
  const [items, setItems] = useState("");
  const [validUntil, setValidUntil] = useState(isoDay(7));
  const [reason, setReason] = useState<(typeof DECLINE_REASONS)[number]>("date_booked");
  const [note, setNote] = useState("");

  const fee = usd(c.feeCents);
  const [drafting, startDraft] = useTransition();
  // Step 8: the assistant drafts; the vendor reviews, edits and sends (never sent automatically).
  const draft = (kind: "question" | "package") =>
    startDraft(async () => {
      setError(null);
      const r = await draftRequestAction(c.id, kind);
      if (!r.ok) return setError(r.error);
      if (kind === "question" && r.question) setQuestion(r.question);
      if (kind === "package" && r.package) {
        setPrice(String(r.package.price));
        setHours(r.package.hours != null ? String(r.package.hours) : "");
        setItems(r.package.deliverables.join("\n"));
      }
    });
  const mine = c.messages.filter((m) => m.sender === "vendor").length;
  const left = timeLeft(c.expiresAt);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) return setError(r.error ?? "Something went wrong.");
      after?.();
      setMode("none");
      router.refresh();
    });

  async function accept() {
    const ok = await confirm({
      title: `Accept and connect for ${fee}?`,
      message: `You'll see ${c.coupleFirstName ?? "the couple"}'s contact details and can message them. If you're already connected, it's free.`,
      confirmLabel: "Accept",
    });
    if (ok) run(() => acceptRequestAction(c.id));
  }

  const terms = [c.package && `${c.package.name} (${dollars(c.package.price)})`, c.hours != null && `${c.hours} hrs`, c.offer != null && `Offer ${dollars(c.offer)}`].filter(Boolean);

  return (
    <article className={`${panelClasses} space-y-3 p-5`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold tracking-wide text-cyan-700 uppercase">
            Direct request{c.reofferNumber > 0 ? ` · New offer ${c.reofferNumber}` : ""}
          </p>
          <h3 className="text-lg font-semibold">
            {c.coupleFirstName ?? "A couple"} · {fmtDate(c.eventDate)}
          </h3>
          <p className="text-sm text-gray-600">
            {[c.venue, c.guestCount != null && `${c.guestCount} guests`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className="rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-800">{STATUS_LABEL[c.status]}</span>
      </div>

      {terms.length > 0 && <p className="font-medium">{terms.join(" · ")}</p>}
      {c.details && <p className="text-sm whitespace-pre-line text-gray-700">{c.details}</p>}

      <ul className="flex flex-wrap gap-2 text-xs">
        <li className={`rounded-full px-2.5 py-1 ${c.dateStatus === "booked" ? "bg-red-50 text-red-800" : c.dateStatus === "free" ? "bg-emerald-50 text-emerald-800" : "bg-gray-100 text-gray-700"}`}>
          Date {c.dateStatus === "booked" ? "booked" : c.dateStatus === "free" ? "free" : "unknown"}
        </li>
        {c.comparison && <li className="rounded-full bg-gray-100 px-2.5 py-1 text-gray-700">{c.comparison}</li>}
        {left && <li className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-900">{left}</li>}
        <li className="rounded-full bg-gray-100 px-2.5 py-1 text-gray-700">{fee} to connect</li>
      </ul>

      {c.messages.length > 0 && (
        <ul className="space-y-2">
          {c.messages.map((m) => (
            <li key={m.id} className={`rounded-lg p-3 text-sm ${m.sender === "vendor" ? "bg-gray-50" : "bg-cyan-50"}`}>
              <span className="font-semibold">{m.sender === "vendor" ? "You" : c.coupleFirstName ?? "Couple"}: </span>
              {m.body}
            </li>
          ))}
        </ul>
      )}

      {c.proposal && (
        <p className="rounded-lg bg-cyan-50/60 p-3 text-sm">
          Your custom package: {dollars(c.proposal.price)}
          {c.proposal.hours ? ` · ${c.proposal.hours} hrs` : ""} · {fee} held until the couple decides (valid until {fmtDate(c.proposal.validUntil)}).
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={accept} className={buttonClasses("primary", "sm")}>
          Accept
        </button>
        {mine < msgLimit && (
          <button type="button" disabled={pending} onClick={() => setMode(mode === "ask" ? "none" : "ask")} className={buttonClasses("outline", "sm")}>
            Ask a question
          </button>
        )}
        <button type="button" disabled={pending} onClick={() => setMode(mode === "package" ? "none" : "package")} className={buttonClasses("outline", "sm")}>
          {c.proposal ? "Replace custom package" : "Send custom package"}
        </button>
        <button type="button" disabled={pending} onClick={() => setMode(mode === "decline" ? "none" : "decline")} className={buttonClasses("ghost", "sm")}>
          Decline
        </button>
      </div>

      {mode === "ask" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (question.trim()) run(() => vendorRequestMessageAction(c.id, question), () => setQuestion(""));
          }}
          className="space-y-2"
        >
          <textarea aria-label="Your question" rows={3} maxLength={500} value={question} onChange={(e) => setQuestion(e.target.value)} className={fieldClasses} />
          <p className={hintClasses}>
            {msgLimit - mine} of {msgLimit} messages left before you connect. Contact details are hidden until then.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={pending || !question.trim()} className={buttonClasses("secondary", "sm")}>
              Send question
            </button>
            <button type="button" disabled={drafting} onClick={() => draft("question")} className={buttonClasses("ghost", "sm")}>
              {drafting ? "Drafting…" : "Draft with your assistant"}
            </button>
          </div>
        </form>
      )}

      {mode === "package" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const p = Math.round(Number(price.replace(/[$,\s]/g, "")));
            if (!Number.isFinite(p) || p <= 0) return setError("Enter the price in whole dollars.");
            const h = hours.trim() ? Number(hours) : undefined;
            run(() =>
              sendProposalAction({
                requestId: c.id,
                price: p,
                hours: h,
                deliverables: items.split("\n").map((s) => s.trim()).filter(Boolean),
                addons: [],
                validUntil,
              })
            );
          }}
          className="grid gap-3 sm:grid-cols-3"
        >
          <div>
            <label htmlFor={`pk-price-${c.id}`} className={labelClasses}>
              Price (USD)
            </label>
            <input id={`pk-price-${c.id}`} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className={fieldClasses} />
          </div>
          <div>
            <label htmlFor={`pk-hours-${c.id}`} className={labelClasses}>
              Hours
            </label>
            <input id={`pk-hours-${c.id}`} type="number" min={0.5} max={24} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} className={fieldClasses} />
          </div>
          <div>
            <label htmlFor={`pk-valid-${c.id}`} className={labelClasses}>
              Valid until
            </label>
            <input id={`pk-valid-${c.id}`} type="date" min={isoDay(0)} max={isoDay(60)} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={fieldClasses} />
          </div>
          <div className="sm:col-span-3">
            <label htmlFor={`pk-items-${c.id}`} className={labelClasses}>
              What&apos;s included (one per line)
            </label>
            <textarea id={`pk-items-${c.id}`} rows={4} value={items} onChange={(e) => setItems(e.target.value)} className={fieldClasses} />
            <p className={hintClasses}>{fee} is held from your balance until the couple decides. It&apos;s charged only if they accept.</p>
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-3">
            <button type="submit" disabled={pending} className={buttonClasses("primary", "sm")}>
              Send package ({fee} held until the couple decides)
            </button>
            <button type="button" disabled={drafting} onClick={() => draft("package")} className={buttonClasses("ghost", "sm")}>
              {drafting ? "Drafting…" : "Draft with your assistant"}
            </button>
          </div>
        </form>
      )}

      {mode === "decline" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (reason === "other" && !note.trim()) return setError("Add a short note.");
            run(() => declineRequestAction({ requestId: c.id, reason, note: note || undefined }));
          }}
          className="space-y-2"
        >
          <label htmlFor={`dc-reason-${c.id}`} className={labelClasses}>
            Reason (the couple sees it)
          </label>
          <select id={`dc-reason-${c.id}`} value={reason} onChange={(e) => setReason(e.target.value as (typeof DECLINE_REASONS)[number])} className={fieldClasses}>
            {DECLINE_REASONS.map((r) => (
              <option key={r} value={r}>
                {r === "price" ? "Offer is below my pricing" : r === "outside_area" ? "Outside my service area" : r === "not_a_fit" ? "Doesn't fit my services" : DECLINE_REASON_LABELS[r]}
              </option>
            ))}
          </select>
          <input aria-label="Note (optional)" placeholder={reason === "other" ? "Note (required)" : "Note (optional)"} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={fieldClasses} />
          <button type="submit" disabled={pending} className={buttonClasses("danger", "sm")}>
            Decline request
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
          {/balance/i.test(error) && (
            <>
              {" "}
              <Link href="/vendor/dashboard/account" className="underline">
                Reload
              </Link>
            </>
          )}
        </p>
      )}
      {confirmDialog}
    </article>
  );
}

/** A closed request; a connected one can be reported as spam (the server checks the 14-day window). */
function ClosedRow({ card: c }: { card: VendorRequestCard }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof SPAM_REASONS)[number]>("fake_couple");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <li className={`${panelClasses} space-y-2 p-3 text-sm`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {c.coupleFirstName ?? "A couple"} · {fmtDate(c.eventDate)} · {STATUS_LABEL[c.status]}
        </span>
        <span className="flex gap-3">
          {c.status === "accepted" && c.threadId && (
            <Link href={`/inbox/${c.threadId}`} className="text-cyan-700 underline">
              Open conversation
            </Link>
          )}
          {c.status === "accepted" && !open && (
            <button type="button" onClick={() => setOpen(true)} className="text-gray-600 underline">
              Report as spam
            </button>
          )}
        </span>
      </div>
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await reportRequestSpamAction(c.id, reason);
              setMsg(r.ok ? "Reported. If Knotly confirms it, the fee comes back to your balance." : r.error);
              if (r.ok) router.refresh();
            });
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <select aria-label="Why is this spam?" value={reason} onChange={(e) => setReason(e.target.value as (typeof SPAM_REASONS)[number])} className={`${fieldClasses} max-w-64`}>
            {SPAM_REASONS.map((r) => (
              <option key={r} value={r}>
                {SPAM_REASON_LABELS[r]}
              </option>
            ))}
          </select>
          <button type="submit" disabled={pending} className={buttonClasses("dangerOutline", "sm")}>
            Report
          </button>
        </form>
      )}
      {msg && <p className="text-gray-700">{msg}</p>}
    </li>
  );
}
