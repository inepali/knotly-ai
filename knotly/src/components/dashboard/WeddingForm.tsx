// src/components/dashboard/WeddingForm.tsx — the Our Wedding form. Every field is optional and
// partial saves are fine; "Post to vendors" saves what's on screen, then posts it.
"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import clsx from "clsx";
import { fieldClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { HOURLY_CATEGORIES, VENDOR_CATEGORIES } from "@/lib/categories";
import { saveAndPostAction, saveWeddingAction } from "@/app/client/dashboard/actions";
import type { VenueStatus } from "@/lib/venue";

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
  needs: { category: string; budget: number | null; hours: number | null }[];
  postedAt: string | null;
};

type Metro = { slug: string; name: string; state: string };

const groups = [...new Set(VENDOR_CATEGORIES.map((c) => c.group))];

/** `today` (YYYY-MM-DD) comes from the server, so the countdown is the same on server and client. */
export default function WeddingForm({ initial, metros, today }: { initial: WeddingFormInitial; metros: Metro[]; today?: string }) {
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
  // category -> budget text ("" = no budget); present key = needed
  const [needs, setNeeds] = useState<Record<string, string>>(
    Object.fromEntries(initial.needs.map((n) => [n.category, n.budget?.toString() ?? ""]))
  );
  // category -> hours of service text ("" = not specified); only used for hourly categories
  const [hours, setHours] = useState<Record<string, string>>(
    Object.fromEntries(initial.needs.map((n) => [n.category, n.hours?.toString() ?? ""]))
  );
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  // Display only: which vendor group is open (the first one with a pick, else the first).
  const [openGroup, setOpenGroup] = useState<string | null>(
    () => groups.find((g) => VENDOR_CATEGORIES.some((c) => c.group === g && initial.needs.some((n) => n.category === c.slug))) ?? groups[0]
  );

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
    needs: Object.keys(needs),
    needBudgets: Object.entries(needs).map(([category, b]) => ({
      category,
      budget: whole(b) ?? null,
      hours: HOURLY_CATEGORIES.has(category) ? Math.min(whole(hours[category] ?? "") ?? 0, 24) || null : null,
    })),
  });

  const canPost = !!v.weddingDate && !!v.metro && Object.keys(needs).length > 0;
  const posted = !!initial.postedAt;

  function save() {
    setMessage(null);
    start(async () => {
      // The server action's input type is the shared Zod schema's; categories are validated there.
      const r = await saveWeddingAction(payload() as never);
      setMessage(r.ok ? { tone: "ok", text: "Saved." } : { tone: "bad", text: r.error });
    });
  }
  function post() {
    setMessage(null);
    start(async () => {
      const r = await saveAndPostAction(payload() as never);
      setMessage(
        r.ok
          ? {
              tone: "ok",
              text: "Posted. Matching vendors are being asked now; their estimates will show up under Estimates.",
            }
          : { tone: "bad", text: r.error }
      );
    });
  }

  // ---- display-only values for the summary card and the checklist (no effect on what's saved) ----
  const city = metros.find((m) => m.slug === v.metro);
  const picked = VENDOR_CATEGORIES.filter((c) => c.slug in needs);
  const money = (n: number) => `$${n.toLocaleString("en-US")}`;
  const totalBudget = whole(v.budgetTotal);
  const setAside = Object.values(needs).reduce((n, b) => n + (whole(b) ?? 0), 0);
  const date = v.weddingDate ? new Date(`${v.weddingDate}T12:00:00`) : null;
  const daysToGo = date && today ? Math.round((date.getTime() - new Date(`${today}T12:00:00`).getTime()) / 86_400_000) : null;
  const checks = [
    { label: "Date", done: !!v.weddingDate },
    { label: "City", done: !!v.metro },
    { label: "At least one vendor type", done: picked.length > 0 },
  ];
  const doneCount = checks.filter((c) => c.done).length;
  const hasStory = !!(v.style || v.loveStory || v.projectDetails);

  return (
    <form
      className="mt-6 space-y-5 pb-4 [scroll-padding-bottom:8rem]"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {/* Summary */}
      <section aria-label="Wedding summary" className="rounded-3xl bg-gray-900 p-5 text-white sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-display text-2xl font-extrabold tracking-tight break-words">{v.partnerNames.trim() || "Your wedding"}</p>
            <p className="mt-1 text-[0.9375rem] text-gray-300">
              {date ? date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "Date not set"}
              {city ? ` · ${city.name}, ${city.state}` : ""}
            </p>
          </div>
          {daysToGo !== null && daysToGo >= 0 && (
            <div className="flex-none rounded-2xl bg-white/10 px-3 py-2 text-center">
              <p className="font-display text-2xl leading-none font-extrabold tabular-nums">
                {daysToGo}
              </p>
              <p className="mt-1 text-xs text-gray-300">{daysToGo === 1 ? "day to go" : "days to go"}</p>
            </div>
          )}
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {[
            ["Guests", whole(v.guestCount)?.toLocaleString("en-US") ?? "—"],
            ["Budget", totalBudget ? money(totalBudget) : "—"],
            ["Vendors", `${picked.length} ${picked.length === 1 ? "type" : "types"}`],
          ].map(([k, val]) => (
            <div key={k} className="rounded-xl bg-white/10 p-3">
              <dt className="text-xs text-gray-300">{k}</dt>
              <dd className="text-base font-bold tabular-nums">{val}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Ready to post: the same three things canPost checks */}
      {!posted && (
        <section aria-labelledby="ready-h" className={clsx(panelClasses, "p-4")}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="ready-h" className="font-display text-base font-bold">
              Ready to post
            </h2>
            <span className="rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-800">{doneCount} of 3</span>
          </div>
          <div className="mt-3 h-1.5 rounded-full bg-gray-200" aria-hidden="true">
            <div className="h-1.5 rounded-full bg-cyan-600 transition-[width] motion-reduce:transition-none" style={{ width: `${(doneCount / 3) * 100}%` }} />
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {checks.map((c) => (
              <li key={c.label} className={clsx("flex items-center gap-1.5", c.done ? "text-cyan-800" : "text-gray-600")}>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                  <path d={c.done ? "M5 12.5l4.5 4.5L19 7.5" : "M12 5v14M5 12h14"} />
                </svg>
                {c.label}
                <span className="sr-only">{c.done ? "(done)" : "(missing)"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 1. The basics */}
      <section aria-labelledby="basics-h" className={clsx(panelClasses, "space-y-4 p-5 sm:p-6")}>
        <StepHeading n={1} id="basics-h">
          The basics
        </StepHeading>
        <Field label="Partner names">
          <input className={fieldClasses} value={v.partnerNames} onChange={set("partnerNames")} placeholder="Priya & Sam" />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Wedding date">
            <input type="date" className={fieldClasses} value={v.weddingDate} onChange={set("weddingDate")} />
          </Field>
          <Field label="City">
            <select className={fieldClasses} value={v.metro} onChange={set("metro")}>
              <option value="">Choose a city</option>
              {metros.map((m) => (
                <option key={m.slug} value={m.slug}>
                  {m.name}, {m.state}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Guests">
            <input inputMode="numeric" className={fieldClasses} value={v.guestCount} onChange={set("guestCount")} placeholder="120" />
          </Field>
          <Field label="Total budget (USD)">
            <input inputMode="numeric" className={fieldClasses} value={v.budgetTotal} onChange={set("budgetTotal")} placeholder="30000" />
          </Field>
        </div>
        {/* The venue is edited on the Venue page (same columns); shown here read-only. */}
        <div>
          <span className={labelClasses}>Venue</span>
          <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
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
                    <span
                      className={clsx(
                        "rounded-full px-2 py-0.5 text-xs font-medium",
                        initial.venueStatus === "booked" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                      )}
                    >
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
            <Link
              href="/client/dashboard/venue"
              className="flex min-h-11 flex-none items-center rounded-lg px-2 text-sm font-semibold text-cyan-700 hover:underline focus-visible:outline-2 focus-visible:outline-cyan-700"
            >
              {initial.venue || initial.area ? "Edit" : "Add"}
              <span className="sr-only"> venue on the Venue page</span>
            </Link>
          </div>
        </div>
      </section>

      {/* 2. Vendors you need */}
      <section aria-labelledby="vendors-h" className={clsx(panelClasses, "p-5 sm:p-6")}>
        <StepHeading n={2} id="vendors-h">
          Vendors you need
        </StepHeading>
        <p className="mt-1 text-sm text-gray-600">Tap to add. Hours and budget are optional; without a budget, your total is used.</p>
        <div className="mt-3 divide-y divide-gray-100 border-y border-gray-100">
          {groups.map((g) => {
            const items = VENDOR_CATEGORIES.filter((c) => c.group === g);
            const count = items.filter((c) => c.slug in needs).length;
            const open = openGroup === g;
            const panelId = `group-${g.replace(/\W+/g, "-").toLowerCase()}`;
            return (
              <div key={g}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={panelId}
                  onClick={() => setOpenGroup(open ? null : g)}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 text-left text-[0.9375rem] font-semibold text-gray-900 focus-visible:outline-2 focus-visible:outline-cyan-700"
                >
                  <span>
                    {g}
                    {count > 0 && <span className="ml-1.5 font-medium text-cyan-700">· {count}</span>}
                  </span>
                  <span aria-hidden="true" className="text-xl text-gray-500">
                    {open ? "−" : "+"}
                  </span>
                </button>
                {open && (
                  <div id={panelId} className="flex flex-wrap gap-2 pb-4">
                    {items.map((c) => {
                      const on = c.slug in needs;
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggle(c.slug)}
                          className={clsx(
                            "min-h-11 cursor-pointer rounded-full px-4 text-sm font-medium ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 motion-reduce:transition-none",
                            on ? "bg-cyan-700 text-white ring-cyan-700" : "bg-white text-gray-900 ring-gray-300 hover:ring-cyan-700"
                          )}
                        >
                          <span aria-hidden="true">{on ? "✓ " : "+ "}</span>
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {picked.length > 0 && (
          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <h3 className="font-semibold text-gray-900">Your list</h3>
              {totalBudget ? (
                <span className="text-gray-600 tabular-nums">
                  {money(setAside)} of {money(totalBudget)} set aside
                </span>
              ) : null}
            </div>
            <ul className="mt-2 space-y-2">
              {picked.map((c) => (
                <li key={c.slug} className="flex items-end gap-2 rounded-xl border border-gray-200 p-2.5">
                  <span className="min-w-0 flex-1 self-center text-sm font-semibold break-words text-gray-900">{c.name}</span>
                  {HOURLY_CATEGORIES.has(c.slug) && (
                    <label className="w-16 flex-none text-xs font-semibold text-gray-600">
                      Hours
                      <input
                        inputMode="numeric"
                        placeholder="6"
                        value={hours[c.slug] ?? ""}
                        onChange={(e) => setHours((s) => ({ ...s, [c.slug]: e.target.value.replace(/\D/g, "").slice(0, 2) }))}
                        className={clsx(fieldClasses, "mt-0.5 min-h-11 text-right tabular-nums")}
                      />
                    </label>
                  )}
                  <label className="w-24 flex-none text-xs font-semibold text-gray-600">
                    Budget
                    <span className="relative mt-0.5 block">
                      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-gray-500">
                        $
                      </span>
                      <input
                        inputMode="numeric"
                        placeholder="0"
                        value={needs[c.slug]}
                        onChange={(e) => setNeeds((s) => ({ ...s, [c.slug]: e.target.value.replace(/\D/g, "") }))}
                        className={clsx(fieldClasses, "min-h-11 pl-6 text-right tabular-nums")}
                      />
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => toggle(c.slug)}
                    aria-label={`Remove ${c.name}`}
                    className="flex size-11 flex-none cursor-pointer items-center justify-center rounded-lg text-xl text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-cyan-700"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* 3. Style & story (optional, folded unless there's something in it) */}
      <details open={hasStory} className={clsx(panelClasses, "group p-5 sm:p-6")}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center gap-3">
            <StepNumber n={3} />
            <span className="font-display text-lg font-bold">Style &amp; story</span>
            <span className="text-xs font-medium text-gray-600">optional</span>
          </span>
          <span aria-hidden="true" className="text-xl text-gray-500 transition-transform group-open:rotate-45 motion-reduce:transition-none">
            +
          </span>
        </summary>
        <div className="mt-4 space-y-4">
          <Field label="Style">
            <input className={fieldClasses} value={v.style} onChange={set("style")} placeholder="boho, outdoor, golden hour" />
          </Field>
          <Field label="Your love story">
            <textarea
              className={fieldClasses}
              rows={4}
              maxLength={2000}
              value={v.loveStory}
              onChange={set("loveStory")}
              placeholder="How you met, what your day means to you."
            />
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
          <p className="text-xs text-gray-600">Vendors read this to understand what matters to you.</p>
        </div>
      </details>

      {/* Save / Post, pinned to the bottom of the screen */}
      <div className="sticky bottom-0 z-10 rounded-t-2xl border-t border-gray-200 bg-white/95 px-4 py-3 shadow-[0_-8px_24px_rgba(17,24,39,0.06)] backdrop-blur-sm print:hidden">
        <div className="flex gap-3">
          <Button type="submit" variant="outline" disabled={pending} className="min-h-12 px-5 text-base">
            {pending ? "Saving…" : "Save"}
          </Button>
          <Button type="button" color="cyan" disabled={pending || !canPost} onClick={post} className="min-h-12 flex-1 text-base">
            {posted ? "Update post" : "Post to vendors"}
          </Button>
        </div>
        {message ? (
          <p role="status" className={clsx("mt-2 text-center text-sm", message.tone === "ok" ? "text-emerald-700" : "text-red-600")}>
            {message.text}
          </p>
        ) : (
          <p className="mt-2 text-center text-xs text-gray-600">
            {!canPost
              ? "To post, add your date, city and at least one vendor type."
              : posted
                ? `Posted ${new Date(initial.postedAt!).toLocaleDateString("en-US", { dateStyle: "medium" })}. Adding a vendor type and updating asks vendors for that type only.`
                : "Vendors free on your date who fit your budget will send estimates."}
          </p>
        )}
      </div>
    </form>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span aria-hidden="true" className="flex size-7 flex-none items-center justify-center rounded-full bg-gray-900 text-xs font-bold text-white">
      {n}
    </span>
  );
}

function StepHeading({ n, id, children }: { n: number; id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-3 font-display text-lg font-bold">
      <StepNumber n={n} />
      {children}
    </h2>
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
