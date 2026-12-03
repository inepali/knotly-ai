// src/components/vendor/VerificationChecklist.tsx — the vendor's three verification steps.
"use client";
import { useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { useRouter } from "next/navigation";
import { fieldClasses, panelClasses } from "@/components/ui/fields";
import { uploadWithTicket } from "@/lib/storage/client";
import { US_STATES, checklist, type StepState, type VerificationStatus } from "@/lib/verification";
import {
  markCallBookedAction,
  requestVerificationUploadAction,
  submitBusinessIdentityAction,
} from "@/app/vendor/dashboard/actions";

const EMPTY: VerificationStatus = {
  call_status: "not_started", call_done_at: null, has_client_review: false, identity_kind: null,
  identity_status: "not_started", identity_note: null, legal_name: null, address_line1: null, address_city: null,
  address_state: null, address_zip: null, ein_last4: null, has_document: false, submitted_at: null,
  verified_at: null, verification_kind: null,
};

const PILL: Record<StepState, { text: string; tone: string }> = {
  todo: { text: "To do", tone: "bg-gray-100 text-gray-700" },
  waiting: { text: "Booked", tone: "bg-cyan-100 text-cyan-900" },
  review: { text: "In review", tone: "bg-amber-100 text-amber-900" },
  attention: { text: "Needs attention", tone: "bg-red-100 text-red-900" },
  done: { text: "Done", tone: "bg-emerald-100 text-emerald-900" },
};

export default function VerificationChecklist({ status, bookingUrl }: { status: VerificationStatus | null; bookingUrl: string | null }) {
  const s = status ?? EMPTY;
  const c = checklist(s);

  if (c.verified) {
    return (
      <div className={`${panelClasses} mt-6 p-6`}>
        <p className="text-lg font-semibold text-emerald-800">✔ You&apos;re verified</p>
        <p className="mt-1 text-sm text-gray-600">
          Your Knotly page shows the {s.verification_kind === "sole_prop" ? "Verified owner" : "Verified business"} badge.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-4">
      <p className="text-sm font-medium text-gray-700">{c.done} of 3 done</p>
      <div className="h-2 rounded-full bg-gray-100">
        <div className="h-2 rounded-full bg-emerald-500 transition-all" style={{ width: `${(c.done / 3) * 100}%` }} />
      </div>

      <Step n={1} title="Talk with the Knotly team" state={c.call}>
        {c.call === "done" ? (
          <p className="text-sm text-gray-600">Thanks for talking with us.</p>
        ) : (
          <CallStep booked={c.call === "waiting"} bookingUrl={bookingUrl} />
        )}
      </Step>

      <Step n={2} title="Have one review from a past client" state={c.review}>
        {c.review === "done" ? (
          <p className="text-sm text-gray-600">You have a review written by a client.</p>
        ) : (
          <p className="text-sm text-gray-600">
            Reviews you add yourself don&apos;t count; it has to come from your client.{" "}
            <Link href="/vendor/dashboard/business#reviews" className="font-medium text-cyan-700 underline">
              Ask a past client for a review →
            </Link>
          </p>
        )}
      </Step>

      <Step n={3} title="Confirm your business" state={c.identity}>
        {c.identity === "done" ? (
          <p className="text-sm text-gray-600">
            {s.legal_name} · EIN ending {s.ein_last4} · approved
          </p>
        ) : c.identity === "review" ? (
          <p className="text-sm text-gray-600">
            We&apos;re checking {s.legal_name} (EIN ending {s.ein_last4}). This usually takes a business day.
          </p>
        ) : (
          <BusinessStep s={s} />
        )}
      </Step>
    </div>
  );
}

function Step({ n, title, state, children }: { n: number; title: string; state: StepState; children: React.ReactNode }) {
  const p = PILL[state];
  return (
    <section className={clsx(panelClasses, "p-5")} aria-labelledby={`step-${n}`}>
      <div className="flex items-start justify-between gap-3">
        <h2 id={`step-${n}`} className="font-semibold">
          <span className="mr-2 text-gray-400">{n}.</span>
          {title}
        </h2>
        <span className={clsx("shrink-0 rounded-full px-2 py-0.5 text-xs font-medium", p.tone)}>{p.text}</span>
      </div>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function CallStep({ booked, bookingUrl }: { booked: boolean; bookingUrl: string | null }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="space-y-3 text-sm text-gray-600">
      <p>A quick 15-minute Google Meet with the business owner, so couples know there&apos;s a real person behind the page.</p>
      {booked && <p className="text-cyan-800">You told us you booked a time. See you on the call!</p>}
      <div className="flex flex-wrap items-center gap-2">
        {bookingUrl ? (
          <a
            href={bookingUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg bg-cyan-500 px-3 py-2 font-semibold text-white hover:bg-cyan-600"
          >
            {booked ? "Change my time" : "Book your call"} ↗
          </a>
        ) : (
          <span>Booking opens soon. We&apos;ll email you.</span>
        )}
        {!booked && bookingUrl && (
          <button
            type="button"
            disabled={pending}
            onClick={async () => {
              setPending(true);
              const r = await markCallBookedAction();
              setPending(false);
              if (!r.ok) setError(r.error);
              else router.refresh();
            }}
            className="rounded-lg border border-gray-300 px-3 py-2 text-gray-700 hover:border-gray-400 disabled:opacity-50"
          >
            I&apos;ve booked
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-red-600">{error}</p>}
    </div>
  );
}

function BusinessStep({ s }: { s: VerificationStatus }) {
  const router = useRouter();
  const [kind, setKind] = useState<"business" | "sole_prop">(s.identity_kind === "sole_prop" ? "sole_prop" : "business");
  const [f, setF] = useState({
    legalName: s.legal_name ?? "",
    ein: "",
    line1: s.address_line1 ?? "",
    city: s.address_city ?? "",
    state: s.address_state ?? "NC",
    zip: s.address_zip ?? "",
  });
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError("Upload your IRS EIN letter or state registration.");
    setPending(true);
    setError("");
    try {
      const t = await requestVerificationUploadAction({ contentType: file.type, bytes: file.size });
      if (!t.ok) return setError(t.error);
      const upErr = await uploadWithTicket(t.data.ticket, file);
      if (upErr) return setError(upErr);
      const r = await submitBusinessIdentityAction({ ...f, docPath: t.data.path });
      if (!r.ok) return setError(r.error);
      setF((x) => ({ ...x, ein: "" })); // don't keep the number in the page
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const input = `${fieldClasses} mt-1`;
  return (
    <div className="space-y-3 text-sm">
      {s.identity_note && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-red-900">
          <strong>From the Knotly team:</strong> {s.identity_note}
        </p>
      )}
      <fieldset className="flex flex-wrap gap-4">
        <legend className="sr-only">Business type</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="kind" checked={kind === "business"} onChange={() => setKind("business")} />
          Registered business (LLC, corporation, partnership)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="kind" checked={kind === "sole_prop"} onChange={() => setKind("sole_prop")} />
          Sole proprietor (no EIN)
        </label>
      </fieldset>

      {kind === "sole_prop" ? (
        <p className="rounded-lg bg-gray-50 px-3 py-2 text-gray-700">
          Sole proprietors will confirm their identity through a secure check by Stripe (Knotly never sees your SSN).
          This option is coming soon. We&apos;ll email you when it&apos;s ready.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <label className="block font-medium text-gray-700">
            Legal business name
            <input className={input} required minLength={2} maxLength={160} value={f.legalName} onChange={set("legalName")} placeholder="Big Day Story LLC" />
          </label>
          <label className="block font-medium text-gray-700">
            EIN
            <input
              className={input}
              required
              inputMode="numeric"
              autoComplete="off"
              maxLength={11}
              value={f.ein}
              onChange={set("ein")}
              placeholder="12-3456789"
            />
            <span className="mt-1 block text-xs font-normal text-gray-500">
              We keep only the last 4 digits. The full number is used once to check your letter, then discarded.
            </span>
          </label>
          <label className="block font-medium text-gray-700">
            Business address
            <input className={input} required maxLength={160} value={f.line1} onChange={set("line1")} placeholder="Street address" autoComplete="street-address" />
          </label>
          <div className="grid grid-cols-[1fr_5rem_7rem] gap-2">
            <input className={fieldClasses} required maxLength={80} value={f.city} onChange={set("city")} placeholder="City" aria-label="City" />
            <select className={fieldClasses} value={f.state} onChange={set("state")} aria-label="State">
              {US_STATES.map((st) => (
                <option key={st}>{st}</option>
              ))}
            </select>
            <input className={fieldClasses} required inputMode="numeric" maxLength={10} value={f.zip} onChange={set("zip")} placeholder="ZIP" aria-label="ZIP code" />
          </div>
          <label className="block font-medium text-gray-700">
            IRS EIN letter (CP 575 or 147C) or state registration
            <input
              type="file"
              required
              accept="application/pdf,image/jpeg,image/png"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm text-gray-700 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2"
            />
            <span className="mt-1 block text-xs font-normal text-gray-500">PDF, JPG or PNG, up to 10 MB. Only the Knotly team can see it.</span>
          </label>
          {error && <p role="alert" className="text-red-600">{error}</p>}
          <button disabled={pending} className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-white hover:bg-cyan-600 disabled:opacity-50">
            {pending ? "Sending…" : "Send for review"}
          </button>
        </form>
      )}
    </div>
  );
}
