// src/components/dashboard/WebsiteAssistantCard.tsx — Agent Settings → "Your assistant on your website".
// Off: what it is, price and trial, Start. On: domains, look, greeting, the snippet, install check.
"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { fieldClasses, panelClasses } from "@/components/ui/fields";
import {
  openBillingAction,
  rotateWidgetKeyAction,
  saveWidgetAction,
  startWebsiteAssistantAction,
} from "@/app/vendor/dashboard/actions";

export type WebsiteAssistantProps = {
  priceLabel: string; // "$19/month"
  trialDays: number; // 0 when they've already had a trial
  includedReplies: number;
  /** Free for everyone until Knotly's public launch (Admin → Pricing): no checkout, no charges. */
  freeLaunch: boolean;
  subscription: { status: string; trialEnd: string | null; periodEnd: string | null; cancelAtPeriodEnd: boolean } | null;
  widget: {
    key: string;
    domains: string[];
    color: string;
    position: "right" | "left";
    greeting: string | null;
    lastSeenAt: string | null;
    lastSeenDomain: string | null;
  } | null;
  snippet: string | null;
  notice: "started" | "canceled" | null;
};

const ACTIVE = ["active", "trialing", "past_due"];
const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" }) : "";

export default function WebsiteAssistantCard(p: WebsiteAssistantProps) {
  const on = p.freeLaunch || (!!p.subscription && ACTIVE.includes(p.subscription.status));
  return (
    <section className={`${panelClasses} mt-8 p-6`} aria-labelledby="website-assistant">
      <h2 id="website-assistant" className="text-lg font-semibold">Your assistant on your own website</h2>
      <p className="mt-1 text-sm text-gray-600">
        Put the same assistant on your website. It answers visitors from your information, checks your dates, and
        collects their details. Leads from your own site are always free.
      </p>
      {p.notice === "started" && !on && (
        <p className="mt-3 rounded-lg bg-cyan-50 px-3 py-2 text-sm text-cyan-900">Thanks! Setting it up; refresh in a moment.</p>
      )}
      {on ? <Active {...p} /> : <Offer {...p} />}
    </section>
  );
}

function Offer(p: WebsiteAssistantProps) {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="mt-4 space-y-3">
      <ul className="list-disc space-y-1 pl-5 text-sm text-gray-700">
        <li>{p.priceLabel}, cancel anytime{p.trialDays > 0 ? `, first ${p.trialDays} days free` : ""}.</li>
        <li>Includes {p.includedReplies.toLocaleString()} website replies a month, on top of your usual allowance. More are billed from your wallet at the normal reply price.</li>
        <li>Up to 3 website addresses. A small &ldquo;Powered by Knotly&rdquo; line shows under the chat.</li>
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError("");
              const r = await startWebsiteAssistantAction();
              if (!r.ok) return setError(r.error);
              window.location.assign(r.url);
            })
          }
        >
          {pending ? "Opening checkout…" : p.trialDays > 0 ? `Start ${p.trialDays}-day free trial` : "Add to my plan"}
        </Button>
        <p className="text-xs text-gray-500">
          {p.trialDays > 0 ? "Card needed; you won't be charged until the trial ends. " : ""}Sales tax is added at checkout.
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

function Active(p: WebsiteAssistantProps) {
  const sub = p.subscription && ACTIVE.includes(p.subscription.status) ? p.subscription : null;
  const w = p.widget;
  const [domains, setDomains] = useState<string[]>([...(w?.domains ?? []), "", "", ""].slice(0, 3));
  const [color, setColor] = useState(w?.color ?? "#5037C3");
  const [position, setPosition] = useState<"right" | "left">(w?.position ?? "right");
  const [greeting, setGreeting] = useState(w?.greeting ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const status = !sub
    ? "Free until Knotly's public launch. We'll tell you before that changes."
    : sub.status === "trialing"
      ? `Free trial until ${day(sub.trialEnd)}`
      : sub.status === "past_due"
        ? "Payment failed. Update your card to keep it running."
        : sub.cancelAtPeriodEnd
          ? `Ends ${day(sub.periodEnd)}`
          : `Renews ${day(sub.periodEnd)}`;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: done } : { ok: false, text: r.error ?? "Something went wrong." });
    });

  return (
    <div className="mt-4 space-y-5">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className={sub?.status === "past_due" ? "font-medium text-red-700" : "font-medium text-emerald-700"}>{status}</span>
        {sub && (
        <button
          type="button"
          className="text-cyan-700 underline"
          onClick={() =>
            start(async () => {
              const r = await openBillingAction();
              if (r.ok) window.location.assign(r.url);
              else setMsg({ ok: false, text: r.error });
            })
          }
        >
          Manage billing
        </button>
        )}
      </div>

      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => saveWidgetAction({ domains, color, position, greeting }), "Saved.");
        }}
      >
        <fieldset>
          <legend className="text-sm font-semibold">Your website addresses</legend>
          <p className="text-xs text-gray-500">The chat only works on these sites (and their subdomains).</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {domains.map((d, i) => (
              <input
                key={i}
                className={fieldClasses}
                placeholder={i === 0 ? "yourstudio.com" : "optional"}
                value={d}
                maxLength={300}
                aria-label={`Website address ${i + 1}`}
                onChange={(e) => setDomains((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
              />
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-6">
          <label className="block text-sm font-medium text-gray-900">
            Button color
            <input type="color" className="ml-2 h-8 w-12 cursor-pointer align-middle" value={color} onChange={(e) => setColor(e.target.value)} />
          </label>
          <fieldset className="text-sm">
            <legend className="font-medium">Corner</legend>
            {(["right", "left"] as const).map((s) => (
              <label key={s} className="mr-4">
                <input type="radio" name="corner" className="mr-1" checked={position === s} onChange={() => setPosition(s)} />
                Bottom {s}
              </label>
            ))}
          </fieldset>
        </div>
        <label className="block text-sm font-medium text-gray-900">
          Opening message <span className="font-normal text-gray-500">(optional)</span>
          <input className={`${fieldClasses} mt-1`} maxLength={200} value={greeting} onChange={(e) => setGreeting(e.target.value)} placeholder="Hi! Ask me about packages or check your date." />
        </label>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        {msg && <p role={msg.ok ? "status" : "alert"} className={msg.ok ? "text-sm text-emerald-700" : "text-sm text-red-700"}>{msg.text}</p>}
      </form>

      {p.snippet && (
        <div>
          <p className="text-sm font-semibold">Add it to your site</p>
          <p className="text-xs text-gray-500">Paste this just before &lt;/body&gt; on every page (or in your site builder&apos;s &ldquo;custom code&rdquo; footer).</p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-gray-900 p-3 text-xs text-gray-100">{p.snippet}</pre>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <button
              type="button"
              className="text-cyan-700 underline"
              onClick={() => {
                navigator.clipboard?.writeText(p.snippet!).then(() => setCopied(true), () => setCopied(false));
              }}
            >
              {copied ? "Copied" : "Copy code"}
            </button>
            <button
              type="button"
              className="text-gray-600 underline"
              onClick={() => {
                if (confirm("Make a new code? The old one stops working, so you'll need to paste the new one on your site."))
                  run(() => rotateWidgetKeyAction(), "New code made. Replace it on your site.");
              }}
            >
              Make a new code
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-600">
            {w?.lastSeenAt
              ? `Working: last opened ${day(w.lastSeenAt)}${w.lastSeenDomain ? ` on ${w.lastSeenDomain}` : ""}.`
              : "Not seen on your site yet. Open your site and click the chat button to check."}
          </p>
        </div>
      )}
      {!w && <p className="text-sm text-gray-600">Add your website address and save to get your code.</p>}
    </div>
  );
}
