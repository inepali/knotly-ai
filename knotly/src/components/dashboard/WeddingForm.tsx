// src/components/dashboard/WeddingForm.tsx — Our Wedding as a five-step tracker: The basics →
// Pick vendors → Post to vendors → Estimates in → Booked. Saving and posting are unchanged: every
// field is optional, partial saves are fine, and "Post to vendors" saves what's on screen, then
// posts it. The tracker only decides which step's fields are on screen.
"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import clsx from "clsx";
import { buttonClasses, fieldClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { HOURLY_CATEGORIES, VENDOR_CATEGORIES, categoryCountName } from "@/lib/categories";
import { saveAndPostAction, saveWeddingAction } from "@/app/client/dashboard/actions";
import type { VenueStatus } from "@/lib/venue";
import { THREAD_STATUS_LABEL, type EstimateCardData } from "@/lib/estimates";
import EstimateCard from "@/components/inbox/EstimateCard";
import MetroSelect, { metroText, type MetroChoice } from "@/components/ui/MetroSelect";
import MoreEstimatesButton from "@/components/dashboard/MoreEstimatesButton";
import { formatPhone } from "@/lib/phone";

/** What has happened since posting (read on the server; display only). */
export type WeddingProgress = {
  estimates: { category: string; estimates: number; cap: number; waiting: number; remaining: number }[];
  /** One card per vendor that sent an estimate (prices only once opened). */
  cards: EstimateCardData[];
  bookedCategories: string[];
};

export type WeddingFormInitial = {
  partnerNames: string;
  weddingDate: string;
  metro: string;
  // Read-only here; edited on the Venue page.
  venue: string;
  venueAddress: string | null;
  venueStatus: VenueStatus;
  area: string;
  guestCount: number | null;
  budgetTotal: number | null;
  style: string;
  loveStory: string;
  projectDetails: string;
  needs: { category: string; budget: number | null; hours: number | null; cap?: number; used?: number }[];
  /** Starting vendor count for a newly picked category (Admin → Pricing default_request_cap). */
  defaultCap?: number;
  postedAt: string | null;
  /**
   * The wedding owner's phone (required before vendors are asked) and no-text / no-call choices.
   * Vendors see these once the couple opens their estimate. Null before the wedding is saved
   * (the person saving it becomes the owner). The partner sees whether a phone is on file only.
   */
  contact: { isOwner: boolean; hasPhone: boolean; phone: string | null; noText: boolean; noCall: boolean } | null;
};

type Metro = MetroChoice;

const groups = [...new Set(VENDOR_CATEGORIES.map((c) => c.group))];

/** `today` (YYYY-MM-DD) comes from the server, so the countdown is the same on server and client. */
export default function WeddingForm({
  initial,
  metros,
  today,
  progress = { estimates: [], cards: [], bookedCategories: [] },
  startStep,
  partnerSlot,
  partnerLabel,
}: {
  initial: WeddingFormInitial;
  metros: Metro[];
  today?: string;
  progress?: WeddingProgress;
  /** Open on this step (1-5) instead of the first unfinished one. */
  startStep?: number;
  /** The partner card (invite / members), shown from the header button. */
  partnerSlot?: React.ReactNode;
  /** Header button text, e.g. "Invite Sam" or "Planning with Sam". */
  partnerLabel?: string;
}) {
  const [v, setV] = useState({
    partnerNames: initial.partnerNames,
    weddingDate: initial.weddingDate,
    metro: initial.metro,
    guestCount: initial.guestCount?.toString() ?? "",
    budgetTotal: initial.budgetTotal?.toString() ?? "",
    style: initial.style,
    loveStory: initial.loveStory,
    projectDetails: initial.projectDetails,
  });
  // The owner's phone and contact choices. A new wedding's creator is its owner.
  const isOwner = initial.contact?.isOwner ?? true;
  const [contact, setContact] = useState({
    phone: formatPhone(initial.contact?.phone),
    noText: initial.contact?.noText ?? false,
    noCall: initial.contact?.noCall ?? false,
  });
  const phoneOnFile = isOwner ? !!contact.phone.trim() : !!initial.contact?.hasPhone;
  // category -> budget text ("" = no budget); present key = needed
  const [needs, setNeeds] = useState<Record<string, string>>(
    Object.fromEntries(initial.needs.map((n) => [n.category, n.budget?.toString() ?? ""]))
  );
  // category -> hours of service text ("" = not specified); only used for hourly categories
  const [hours, setHours] = useState<Record<string, string>>(
    Object.fromEntries(initial.needs.map((n) => [n.category, n.hours?.toString() ?? ""]))
  );
  // category -> how many vendors (estimates + direct requests); never below what's in use
  const defaultCap = initial.defaultCap ?? 5;
  const [caps, setCaps] = useState<Record<string, string>>(
    Object.fromEntries(initial.needs.map((n) => [n.category, String(n.cap ?? defaultCap)]))
  );
  const minCap = Object.fromEntries(initial.needs.map((n) => [n.category, Math.max(1, n.used ?? 0)])) as Record<string, number>;
  // The number typed, kept between what's in use (or 1) and 50; empty means the default.
  const capOf = (category: string) => {
    const n = Number(caps[category]);
    return Math.min(50, Math.max(minCap[category] ?? 1, Number.isInteger(n) && n > 0 ? n : defaultCap));
  };
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setV((s) => ({ ...s, [k]: e.target.value }));
  const toggle = (category: string) =>
    setNeeds((s) => {
      const next = { ...s };
      if (category in next) delete next[category];
      else next[category] = "";
      return next;
    });

  const whole = (s: string) => (s.trim() && Number.isFinite(Number(s)) ? Math.round(Number(s)) : undefined);
  const payload = () => ({
    partnerNames: v.partnerNames.trim() || undefined,
    weddingDate: v.weddingDate || undefined,
    metro: v.metro || undefined,
    // No venue/area here: they come from the Venue page, so this save never changes them.
    guestCount: whole(v.guestCount),
    budgetTotal: whole(v.budgetTotal),
    style: v.style.trim() || undefined,
    // sent even when empty, so clearing the box clears the saved text
    loveStory: v.loveStory.trim(),
    projectDetails: v.projectDetails.trim(),
    // Only the owner sends contact; a blank phone is caught before Continue / Post.
    contact: isOwner && contact.phone.trim() ? { phone: contact.phone.trim(), noText: contact.noText, noCall: contact.noCall } : undefined,
    needs: Object.keys(needs),
    needBudgets: Object.entries(needs).map(([category, b]) => ({
      category,
      budget: whole(b) ?? null,
      hours: HOURLY_CATEGORIES.has(category) ? Math.min(whole(hours[category] ?? "") ?? 0, 24) || null : null,
      cap: capOf(category),
    })),
  });

  const canPost = !!v.weddingDate && !!v.metro && Object.keys(needs).length > 0 && phoneOnFile;
  const PHONE_MISSING = isOwner
    ? "Your phone number is required. Vendors see it only after you open their estimate, and you can choose no texts or no calls."
    : "Your partner who created this wedding needs to add their phone number before vendors can be asked.";
  const posted = !!initial.postedAt;

  function save(then?: () => void) {
    setMessage(null);
    start(async () => {
      // The server action's input type is the shared Zod schema's; categories are validated there.
      const r = await saveWeddingAction(payload() as never);
      if (r.ok && then) then();
      else setMessage(r.ok ? { tone: "ok", text: "Saved." } : { tone: "bad", text: r.error });
    });
  }
  function post() {
    setMessage(null);
    start(async () => {
      const r = await saveAndPostAction(payload() as never);
      if (r.ok) setView(4);
      setMessage(
        r.ok
          ? { tone: "ok", text: "Posted. Matching vendors are being asked now; their estimates will show up in step 4." }
          : { tone: "bad", text: r.error }
      );
    });
  }

  // ---- the tracker (display only; nothing here changes what's saved) ----
  const city = metros.find((m) => m.slug === v.metro);
  const picked = VENDOR_CATEGORIES.filter((c) => c.slug in needs);
  const money = (n: number) => `$${n.toLocaleString("en-US")}`;
  const totalBudget = whole(v.budgetTotal);
  const guests = whole(v.guestCount);
  const date = v.weddingDate ? new Date(`${v.weddingDate}T12:00:00`) : null;
  const daysToGo = date && today ? Math.round((date.getTime() - new Date(`${today}T12:00:00`).getTime()) / 86_400_000) : null;
  const estimatesIn = progress.estimates.reduce((n, c) => n + c.estimates, 0);
  const bookedCount = progress.bookedCategories.length;
  const neededCount = Math.max(initial.needs.length, picked.length);

  const done = [
    !!initial.weddingDate && !!initial.metro && !!initial.contact?.hasPhone, // 1. basics saved (what posting needs)
    initial.needs.length > 0, // 2. vendor types saved
    posted, // 3. posted
    estimatesIn > 0, // 4. at least one estimate
    neededCount > 0 && bookedCount >= neededCount, // 5. every vendor type booked
  ];
  const current = Math.max(1, done.findIndex((d) => !d) + 1 || 5);
  const [view, setView] = useState(startStep && startStep >= 1 && startStep <= 5 ? startStep : current);
  const STEPS = [
    { title: "The basics", heading: "Start with the basics", lead: "Your date and metro area are all vendors need to check they're free. Your phone stays private until you open an estimate." },
    { title: "Pick vendors", heading: "Pick your vendors", lead: "Tell us who you still need. Vendors quote on exactly this." },
    { title: "Post to vendors", heading: "Post to vendors", lead: "Vendors free on your date who fit your budget will send estimates." },
    { title: "Estimates in", heading: "Estimates coming in", lead: "Review an estimate to see the price. Then you can message that vendor." },
    { title: "Booked", heading: "Book your team", lead: "Record each booking in Budget so your numbers stay right." },
  ];
  const statusOf = (i: number) => (done[i] ? "Done" : i + 1 === current ? "In progress" : "Up next");
  const step = STEPS[view - 1];

  return (
    // A div, not a form: the partner card in the header has its own <form>, and forms can't nest.
    <div className="space-y-6">
      {/* Header: who, when, where; days to go; invite */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold tracking-tight break-words text-gray-900 sm:text-4xl">
            {v.partnerNames.trim() || "Our Wedding"}
          </h1>
          <p className="mt-1.5 text-base text-gray-600">
            {[
              date ? date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "Date not set",
              city && metroText(city),
              guests && `${guests.toLocaleString("en-US")} guests`,
              totalBudget && money(totalBudget),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {daysToGo !== null && daysToGo >= 0 && (
            <span className="inline-flex min-h-10 items-center rounded-full bg-gray-900 px-4 text-sm font-semibold text-white tabular-nums">
              {daysToGo} {daysToGo === 1 ? "day" : "days"} to go
            </span>
          )}
          {partnerSlot && (
            <details className="group relative">
              <summary className={clsx(buttonClasses("outline", "md"), "list-none rounded-full [&::-webkit-details-marker]:hidden")}>
                {partnerLabel ?? "Invite your partner"}
              </summary>
              <div className="absolute right-0 z-20 mt-2 w-[min(32rem,calc(100vw-2rem))]">{partnerSlot}</div>
            </details>
          )}
        </div>
      </header>

      {/* Tracker */}
      <section aria-labelledby="step-h" className={clsx(panelClasses, "p-5 sm:p-8")}>
        <p className="text-xs font-semibold tracking-widest text-cyan-800 uppercase">
          Step {view} of 5{posted ? " · Live" : ""}
        </p>
        <h2 id="step-h" className="mt-1 font-display text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
          {step.heading}
        </h2>
        <p className="mt-1 text-base text-gray-600">{step.lead}</p>

        <div className="mt-6 grid grid-cols-5 gap-2" aria-hidden="true">
          {STEPS.map((s, i) => (
            <span
              key={s.title}
              className={clsx(
                "h-2 rounded-full",
                done[i]
                  ? "bg-cyan-700"
                  : i + 1 === current
                    ? "bg-[repeating-linear-gradient(135deg,var(--color-cyan-700)_0_6px,var(--color-cyan-300)_6px_12px)]"
                    : "bg-gray-200"
              )}
            />
          ))}
        </div>

        <ol className="mt-4 grid grid-cols-5 gap-2">
          {STEPS.map((s, i) => {
            const n = i + 1;
            const selected = n === view;
            return (
              <li key={s.title}>
                <button
                  type="button"
                  onClick={() => {
                    setMessage(null);
                    setView(n);
                  }}
                  aria-current={n === current ? "step" : undefined}
                  aria-pressed={selected}
                  className={clsx(
                    "flex h-full w-full cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 px-1 py-3 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700",
                    selected ? "border-cyan-700 bg-white" : "border-transparent hover:bg-gray-50"
                  )}
                >
                  <span
                    className={clsx(
                      "flex size-9 items-center justify-center rounded-full text-sm font-semibold",
                      done[i]
                        ? "bg-cyan-700 text-white"
                        : n === current
                          ? "bg-white text-cyan-800 ring-2 ring-cyan-700 ring-offset-2 ring-offset-cyan-50"
                          : "bg-gray-100 text-gray-600"
                    )}
                  >
                    {done[i] ? (
                      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                    ) : (
                      n
                    )}
                  </span>
                  <span className="text-xs font-semibold break-words text-gray-900 sm:text-sm">{s.title}</span>
                  <span className="hidden text-xs text-gray-600 sm:block">{statusOf(i)}</span>
                  <span className="sr-only sm:hidden">{statusOf(i)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {/* The selected step */}
      <form
        aria-label={step.title}
        className={clsx(panelClasses, "p-5 sm:p-8")}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {view === 1 && (
          <div className="space-y-5">
            <Field label="Partner names">
              <input className={fieldClasses} value={v.partnerNames} onChange={set("partnerNames")} placeholder="Priya & Sam" />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Wedding date">
                <input type="date" className={fieldClasses} value={v.weddingDate} onChange={set("weddingDate")} />
              </Field>
              <MetroSelect
                metros={metros}
                value={v.metro}
                onChange={(metro) => setV((s) => ({ ...s, metro }))}
                helper="The wedding market you're in. Pick the closest one; vendors still check distance to your venue."
              />
              <Field label="Guests">
                <input inputMode="numeric" className={fieldClasses} value={v.guestCount} onChange={set("guestCount")} placeholder="120" />
              </Field>
              <Field label="Total budget (USD)">
                <input inputMode="numeric" className={fieldClasses} value={v.budgetTotal} onChange={set("budgetTotal")} placeholder="30000" />
              </Field>
            </div>
            <ContactFields
              isOwner={isOwner}
              hasPhone={!!initial.contact?.hasPhone}
              value={contact}
              onChange={(c) => setContact((s) => ({ ...s, ...c }))}
            />
            <VenueRow initial={initial} />
            <StepFooter>
              <button
                type="button"
                disabled={pending}
                onClick={() => (phoneOnFile ? save(() => setView(2)) : setMessage({ tone: "bad", text: PHONE_MISSING }))}
                className={buttonClasses("primary", "lg")}
              >
                {pending ? "Saving…" : "Continue"}
              </button>
            </StepFooter>
          </div>
        )}

        {view === 2 && (
          <div>
            <h3 className="font-display text-xl font-bold text-gray-900">What do you still need?</h3>
            <p className="mt-1 text-base text-gray-600">Tap to add. Leave budgets blank and we&apos;ll use your total.</p>
            <div className="mt-5 space-y-5">
              {groups.map((g) => (
                <fieldset key={g}>
                  <legend className="text-xs font-semibold tracking-widest text-gray-600 uppercase">{g}</legend>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {VENDOR_CATEGORIES.filter((c) => c.group === g).map((c) => {
                      const on = c.slug in needs;
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggle(c.slug)}
                          className={clsx(
                            "min-h-11 cursor-pointer rounded-full px-4 text-base font-medium ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700",
                            on ? "bg-cyan-700 text-white ring-cyan-700" : "bg-white text-gray-900 ring-gray-300 hover:ring-gray-400"
                          )}
                        >
                          <span aria-hidden="true">{on ? "✓ " : "+ "}</span>
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>

            {picked.length > 0 && (
              <div className="mt-6 border-t border-gray-200 pt-5">
                <h4 className="text-base font-semibold text-gray-900">
                  Your list · {picked.length} {picked.length === 1 ? "vendor" : "vendors"}
                </h4>
                <ul className="mt-3 space-y-2">
                  {picked.map((c) => (
                    <li key={c.slug} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-gray-50 px-4 py-3 text-base text-gray-600 md:flex-nowrap">
                      {/* Reads as a sentence: "Get 3 Photographers · 8 hrs · $3,000" (client-direct-request-spec.md D2). */}
                      <span className="flex flex-none items-center gap-2">
                        Get
                        <input
                          inputMode="numeric"
                          maxLength={2}
                          aria-label={`How many ${categoryCountName(c.slug, 2)}`}
                          value={caps[c.slug] ?? String(defaultCap)}
                          onChange={(e) => setCaps((s) => ({ ...s, [c.slug]: e.target.value.replace(/\D/g, "").slice(0, 2) }))}
                          onBlur={() => setCaps((s) => ({ ...s, [c.slug]: String(capOf(c.slug)) }))}
                          className={clsx(fieldClasses, "w-12! text-center tabular-nums")}
                        />
                      </span>
                      <span className="min-w-40 flex-1 font-semibold break-words text-gray-900">{categoryCountName(c.slug, capOf(c.slug))}</span>
                      {/* A fixed slot for hours (empty when the category isn't hourly), so the budget lines up. */}
                      <span className="flex flex-none items-center md:w-24">
                        {HOURLY_CATEGORIES.has(c.slug) && (
                          <label className="flex items-center gap-2 text-sm whitespace-nowrap">
                            <input
                              inputMode="numeric"
                              maxLength={2}
                              placeholder="6"
                              aria-label={`Hours of ${c.name} coverage`}
                              value={hours[c.slug] ?? ""}
                              onChange={(e) => setHours((s) => ({ ...s, [c.slug]: e.target.value.replace(/\D/g, "").slice(0, 2) }))}
                              className={clsx(fieldClasses, "w-12! text-center tabular-nums")}
                            />
                            hrs
                          </label>
                        )}
                      </span>
                      <span className="relative flex-none">
                        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-gray-500">
                          $
                        </span>
                        <input
                          inputMode="numeric"
                          maxLength={5}
                          placeholder="budget"
                          aria-label={`${c.name} budget (optional)`}
                          value={needs[c.slug]}
                          onChange={(e) => setNeeds((s) => ({ ...s, [c.slug]: e.target.value.replace(/\D/g, "").slice(0, 5) }))}
                          className={clsx(fieldClasses, "w-24! pl-5! text-right tabular-nums")}
                        />
                      </span>
                      <button
                        type="button"
                        onClick={() => toggle(c.slug)}
                        aria-label={`Remove ${c.name}`}
                        className="ml-auto flex size-10 flex-none cursor-pointer items-center justify-center rounded-lg text-xl text-gray-600 hover:bg-gray-200"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-sm text-gray-600">How many estimates and requests you want for each type. Starts at {defaultCap}.</p>
              </div>
            )}
            <StepFooter>
              <button
                type="button"
                disabled={pending || picked.length === 0}
                onClick={() => save(() => setView(3))}
                className={buttonClasses("primary", "lg")}
              >
                {pending ? "Saving…" : picked.length ? `Continue with ${picked.length} ${picked.length === 1 ? "vendor" : "vendors"}` : "Pick at least one vendor"}
              </button>
            </StepFooter>
          </div>
        )}

        {view === 3 && (
          <div className="space-y-6">
            <div>
              <h3 className="font-display text-xl font-bold text-gray-900">What vendors will see</h3>
              <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                {[
                  ["Date", date ? date.toLocaleDateString("en-US", { dateStyle: "long" }) : null, 1],
                  ["Metro area", city ? metroText(city) : null, 1],
                  ["Guests", guests ? guests.toLocaleString("en-US") : null, 1],
                  ["Budget", totalBudget ? money(totalBudget) : null, 1],
                  ["Vendors", picked.length ? picked.map((c) => c.name).join(", ") : null, 2],
                  [
                    "Your contact (after you open their estimate)",
                    phoneOnFile
                      ? [isOwner ? contact.phone.trim() : "Phone on file", contact.noText && "no texts", contact.noCall && "no calls"]
                          .filter(Boolean)
                          .join(" · ")
                      : null,
                    1,
                  ],
                ].map(([k, val, go]) => (
                  <div key={k as string} className={clsx("rounded-xl bg-gray-50 px-4 py-3", (k === "Vendors" || String(k).startsWith("Your contact")) && "sm:col-span-2")}>
                    <dt className="text-sm text-gray-600">{k}</dt>
                    <dd className="mt-0.5 flex items-center justify-between gap-3 text-base font-semibold text-gray-900">
                      {val ?? <span className="font-normal text-gray-600">Not set</span>}
                      <button type="button" onClick={() => setView(go as number)} className="text-sm font-semibold text-cyan-700 hover:underline">
                        Edit<span className="sr-only"> {k}</span>
                      </button>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <details open={!!(v.style || v.loveStory || v.projectDetails)} className="group rounded-xl border border-gray-200 p-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                <span>
                  <span className="text-base font-semibold text-gray-900">Tell vendors more</span>{" "}
                  <span className="text-sm text-gray-600">optional</span>
                </span>
                <span aria-hidden="true" className="text-xl text-gray-500 transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <div className="mt-4 space-y-4">
                <Field label="Style">
                  <input className={fieldClasses} value={v.style} onChange={set("style")} placeholder="boho, outdoor, golden hour" />
                </Field>
                <Field label="Your love story">
                  <textarea className={fieldClasses} rows={4} maxLength={2000} value={v.loveStory} onChange={set("loveStory")} placeholder="How you met, what your day means to you." />
                </Field>
                <Field label="Details for vendors">
                  <textarea
                    className={fieldClasses}
                    rows={4}
                    maxLength={2000}
                    value={v.projectDetails}
                    onChange={set("projectDetails")}
                    placeholder="Timeline, must-have shots or songs, venue rules, what you expect from them."
                  />
                </Field>
              </div>
            </details>
            <StepFooter
              hint={
                !canPost
                  ? phoneOnFile
                    ? "To post, add your date, metro area and at least one vendor type."
                    : "To post, add your date, metro area, at least one vendor type and your phone number (The basics)."
                  : posted
                    ? `Posted ${new Date(initial.postedAt!).toLocaleDateString("en-US", { dateStyle: "medium" })}. Adding a vendor type and updating asks vendors for that type only.`
                    : undefined
              }
            >
              <button type="submit" disabled={pending} className={buttonClasses("outline", "lg")}>
                Save
              </button>
              <button type="button" disabled={pending || !canPost} onClick={post} className={buttonClasses("primary", "lg")}>
                {pending ? "Posting…" : posted ? "Update post" : "Post to vendors"}
              </button>
            </StepFooter>
          </div>
        )}

        {view === 4 && (
          <div>
            {!posted ? (
              <Empty text="Estimates start once you post to vendors." action="Go to Post to vendors" onClick={() => setView(3)} />
            ) : (
              <div className="space-y-8">
                {[...new Set([...progress.estimates.map((c) => c.category), ...progress.cards.map((c) => c.vendor?.category ?? "other")])].map((category) => {
                  const p = progress.estimates.find((c) => c.category === category);
                  const list = progress.cards.filter((c) => (c.vendor?.category ?? "other") === category);
                  const name = VENDOR_CATEGORIES.find((x) => x.slug === category)?.name ?? category;
                  return (
                    <section key={category} aria-labelledby={`est-${category}`}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 id={`est-${category}`} className="font-display text-xl font-bold text-gray-900">
                          {name}
                        </h3>
                        {p && (
                          <p className="text-sm text-gray-600 tabular-nums">
                            {p.estimates} of {p.cap} estimates
                            {p.waiting > 0 && ` · ${p.waiting} still responding`}
                          </p>
                        )}
                      </div>

                      {list.length > 0 ? (
                        <ul className="mt-3 grid gap-4 sm:grid-cols-2">
                          {list.map((c) => (
                            <li key={c.threadId} className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5">
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <p className="text-base font-semibold break-words text-gray-900">
                                    {c.vendor ? (
                                      <Link href={`/vendors/${c.vendor.id}`} className="hover:underline">
                                        {c.vendor.name}
                                      </Link>
                                    ) : (
                                      "Vendor"
                                    )}
                                  </p>
                                  <p className="text-sm text-gray-600">{THREAD_STATUS_LABEL[c.threadStatus] ?? "Estimate received"}</p>
                                </div>
                              </div>
                              {/* "Review estimate" reveals the price. That first open is the paid moment for
                                  the vendor (view_quote), and unlocks messages. */}
                              <EstimateCard estimate={c.estimate} side="couple" />
                              {c.estimate.opened && (
                                <Link href={`/inbox/${c.threadId}`} className={clsx(buttonClasses("outline", "md"), "mt-3 self-start")}>
                                  Message {c.vendor?.name ?? "vendor"}
                                </Link>
                              )}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-3 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
                          {p && p.remaining === 0 && p.waiting === 0
                            ? "No available vendors for this category yet."
                            : "Matching vendors are looking at your post. Estimates will appear here."}
                        </p>
                      )}

                      {p && p.estimates >= p.cap && p.remaining > 0 && (
                        <div className="mt-3">
                          <MoreEstimatesButton category={category} />
                        </div>
                      )}
                      {p && list.length > 0 && p.remaining === 0 && p.waiting === 0 && p.estimates < p.cap && (
                        <p className="mt-3 text-sm text-gray-600">No more available vendors for this category yet.</p>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {view === 5 && (
          <div>
            <p className="font-display text-4xl font-extrabold tracking-tight text-gray-900 tabular-nums">
              {bookedCount} <span className="text-xl font-semibold text-gray-600">of {neededCount || 0} vendor types booked</span>
            </p>
            <ul className="mt-5 flex flex-wrap gap-2">
              {picked.map((c) => {
                const isBooked = progress.bookedCategories.includes(c.slug);
                return (
                  <li key={c.slug} className={clsx("rounded-full px-3 py-1.5 text-sm font-medium", isBooked ? "bg-cyan-700 text-white" : "bg-gray-100 text-gray-700")}>
                    {isBooked ? "✓ " : ""}
                    {c.name}
                    <span className="sr-only">{isBooked ? " (booked)" : " (not booked yet)"}</span>
                  </li>
                );
              })}
            </ul>
            <StepFooter>
              <button type="button" onClick={() => setView(4)} className={buttonClasses("outline", "lg")}>
                Estimates
              </button>
              <Link href="/client/dashboard/budget" className={buttonClasses("primary", "lg")}>
                Record a booking in Budget
              </Link>
            </StepFooter>
          </div>
        )}

        {message && (
          <p role="status" className={clsx("mt-4 text-right text-sm", message.tone === "ok" ? "text-emerald-700" : "text-red-600")}>
            {message.text}
          </p>
        )}
      </form>
    </div>
  );
}

function StepFooter({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="mt-6 border-t border-gray-200 pt-5">
      <div className="flex flex-wrap justify-end gap-3">{children}</div>
      {hint && <p className="mt-2 text-right text-sm text-gray-600">{hint}</p>}
    </div>
  );
}

function Empty({ text, action, onClick }: { text: string; action: string; onClick: () => void }) {
  return (
    <div className="rounded-xl bg-gray-50 px-5 py-8 text-center">
      <p className="text-base text-gray-700">{text}</p>
      <button type="button" onClick={onClick} className={clsx(buttonClasses("outline", "md"), "mt-4")}>
        {action}
      </button>
    </div>
  );
}

/** The venue is edited on the Venue page (same columns); shown here read-only. */
function VenueRow({ initial }: { initial: WeddingFormInitial }) {
  return (
    <div>
      <span className={labelClasses}>Venue</span>
      <div className="flex items-center gap-3 rounded-xl bg-gray-50 p-3">
        <span aria-hidden="true" className="flex size-10 flex-none items-center justify-center rounded-lg bg-cyan-50 text-cyan-700">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-5">
            <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
            <circle cx="12" cy="9.5" r="2.5" />
          </svg>
        </span>
        <div className="min-w-0 flex-1 text-sm">
          {initial.venue ? (
            <>
              <span className="flex flex-wrap items-center gap-2 font-semibold text-gray-900">
                {initial.venue}
                <span className={clsx("rounded-full px-2 py-0.5 text-xs font-medium", initial.venueStatus === "booked" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800")}>
                  {initial.venueStatus === "booked" ? "Booked" : "Considering"}
                </span>
              </span>
              <span className="block text-xs text-gray-600">{initial.venueAddress ?? "Vendors use this to check if they travel to your wedding."}</span>
            </>
          ) : initial.area ? (
            <span className="text-gray-700">
              Not booked yet · <span className="font-semibold text-gray-900">{initial.area}</span>
            </span>
          ) : (
            <span className="text-gray-600">No venue yet. Vendors use it to check if they travel to you.</span>
          )}
        </div>
        <Link href="/client/dashboard/venue" className="flex min-h-10 flex-none items-center rounded-lg px-2 text-sm font-semibold text-cyan-700 hover:underline">
          {initial.venue || initial.area ? "Edit" : "Add"}
          <span className="sr-only"> venue on the Venue page</span>
        </Link>
      </div>
    </div>
  );
}

/**
 * The owner's phone (required) and contact choices. Vendors see these only after the couple opens
 * their estimate. The partner can't change the owner's contact, so they see a note instead.
 */
function ContactFields({
  isOwner,
  hasPhone,
  value,
  onChange,
}: {
  isOwner: boolean;
  hasPhone: boolean;
  value: { phone: string; noText: boolean; noCall: boolean };
  onChange: (v: Partial<{ phone: string; noText: boolean; noCall: boolean }>) => void;
}) {
  if (!isOwner) {
    return (
      <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-700">
        {hasPhone
          ? "Vendors contact the partner who created this wedding, using the phone they added."
          : "The partner who created this wedding needs to add their phone number before vendors can be asked."}
      </p>
    );
  }
  return (
    <fieldset className="space-y-3">
      <label className="block">
        <span className={labelClasses}>
          Your phone <span className="text-red-700" aria-hidden="true">*</span>
          <span className="sr-only"> (required)</span>
        </span>
        <input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          aria-required="true"
          maxLength={25}
          className={fieldClasses}
          value={value.phone}
          onChange={(e) => onChange({ phone: e.target.value })}
          placeholder="(704) 555-0100"
        />
        <span className="mt-1 block text-sm text-gray-600">
          Required. Vendors see it only after you open their estimate.
        </span>
      </label>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-base text-gray-800">
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5 accent-cyan-700" checked={value.noText} onChange={(e) => onChange({ noText: e.target.checked })} />
          No texts, please
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5 accent-cyan-700" checked={value.noCall} onChange={(e) => onChange({ noCall: e.target.checked })} />
          No calls, please
        </label>
      </div>
    </fieldset>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={labelClasses}>{label}</span>
      {children}
    </label>
  );
}
