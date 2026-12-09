"use client";
// The couple (or vendor) waitlist form on /coming-soon.
import { useState } from "react";
import { fieldClasses } from "@/components/ui/fields";
import { joinWaitlistAction } from "./actions";

export default function WaitlistForm({
  kind,
  source,
  defaultCity = "",
  category,
  vendorId,
}: {
  kind: "couple" | "vendor";
  source?: string;
  /** Filled in from the listing or vendor page the couple came from. */
  defaultCity?: string;
  category?: string;
  vendorId?: string;
}) {
  const [email, setEmail] = useState("");
  const [weddingDate, setWeddingDate] = useState("");
  const [city, setCity] = useState(defaultCity);
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await joinWaitlistAction({ kind, email, weddingDate, city, category, vendorId, source, website });
      if (r.ok) setDone(true);
      else setError(r.error);
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <p role="status" className="rounded-2xl bg-cyan-50 p-5 text-cyan-900">
        You&apos;re on the list. We&apos;ll email you when Knotly opens{kind === "couple" ? " for couples" : " in your area"}.
      </p>
    );

  return (
    <form onSubmit={submit} className="space-y-3 rounded-3xl bg-white p-6 text-left shadow-xl shadow-gray-900/10 ring-1 ring-gray-900/5">
      <label className="block text-sm font-medium text-gray-700">
        Email
        <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${fieldClasses} mt-1`} />
      </label>
      {kind === "couple" && (
        <label className="block text-sm font-medium text-gray-700">
          Wedding date <span className="font-normal text-gray-500">(optional)</span>
          <input type="date" value={weddingDate} onChange={(e) => setWeddingDate(e.target.value)} className={`${fieldClasses} mt-1`} />
        </label>
      )}
      <label className="block text-sm font-medium text-gray-700">
        City <span className="font-normal text-gray-500">(optional)</span>
        <input value={city} maxLength={200} onChange={(e) => setCity(e.target.value)} className={`${fieldClasses} mt-1`} />
      </label>
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="hidden"
      />
      <button disabled={busy} className="w-full rounded-lg bg-cyan-700 px-3 py-2 font-semibold text-white hover:bg-cyan-800 disabled:opacity-50">
        {busy ? "Please wait…" : "Join the waitlist"}
      </button>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
