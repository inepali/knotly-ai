"use client";
// The message form on /contact.
import { useState } from "react";
import { buttonClasses, fieldClasses, labelClasses } from "@/components/ui/fields";
import { CONTACT, CONTACT_TYPES } from "@/lib/contact";
import { sendContactAction } from "./actions";

const empty = { name: "", email: "", contactType: "", subject: "", message: "", website: "" };

export default function ContactForm() {
  const [v, setV] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await sendContactAction(v);
      if (r.ok) setSent(true);
      else setError(r.error);
    } catch {
      setError(`Couldn't send that. Please try again, or email ${CONTACT.email}.`);
    } finally {
      setBusy(false);
    }
  }

  if (sent)
    return (
      <div role="status" className="mt-8 rounded-2xl bg-cyan-50 p-6 text-cyan-900 ring-1 ring-cyan-100">
        <p className="text-lg font-semibold">Thanks, {v.name.split(" ")[0] || "there"}. Your message is on its way.</p>
        <p className="mt-2 text-sm">
          We&apos;ll reply to <strong>{v.email}</strong> as soon as we can.
        </p>
        <button
          type="button"
          className={`${buttonClasses("outline", "md")} mt-5`}
          onClick={() => {
            setV(empty);
            setSent(false);
          }}
        >
          Send another message
        </button>
      </div>
    );

  return (
    <form onSubmit={submit} className="mt-8 space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block">
          <span className={labelClasses}>Full name</span>
          <input className={fieldClasses} value={v.name} onChange={set("name")} required maxLength={100} autoComplete="name" placeholder="Olivia Bennett" />
        </label>
        <label className="block">
          <span className={labelClasses}>Email address</span>
          <input
            type="email"
            className={fieldClasses}
            value={v.email}
            onChange={set("email")}
            required
            maxLength={254}
            autoComplete="email"
            placeholder="olivia@example.com"
          />
        </label>
      </div>
      <label className="block">
        <span className={labelClasses}>Contact type</span>
        <select className={fieldClasses} value={v.contactType} onChange={set("contactType")} required>
          <option value="" disabled>
            Select a reason for contacting us…
          </option>
          {CONTACT_TYPES.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={labelClasses}>Subject</span>
        <input className={fieldClasses} value={v.subject} onChange={set("subject")} required maxLength={150} placeholder="How can we help?" />
      </label>
      <label className="block">
        <span className={labelClasses}>Message</span>
        <textarea
          className={fieldClasses}
          value={v.message}
          onChange={set("message")}
          required
          minLength={10}
          maxLength={5000}
          rows={6}
          placeholder="Tell us a bit more…"
        />
      </label>
      {/* Honeypot: hidden from people and screen readers. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={v.website} onChange={set("website")} />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className={`${buttonClasses("primary", "lg")} w-full sm:w-auto`}>
        {busy ? "Sending…" : "Send message"}
        {!busy && (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" />
          </svg>
        )}
      </button>
    </form>
  );
}
