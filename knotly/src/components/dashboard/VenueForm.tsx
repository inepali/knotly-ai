// src/components/dashboard/VenueForm.tsx — the Venue page form. The venue (or wedding area) is the
// same one Our Wedding edits; the rest are the couple's own notes about it. Every field is optional.
"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { fieldClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import PlaceInput, { type PickedPlace } from "@/components/ui/PlaceInput";
import { recordBookingAction, saveVenueAction } from "@/app/client/dashboard/actions";
import { VENUE_RULES, type VenueRuleKey, type VenueStatus } from "@/lib/venue";

export type VenueFormInitial = {
  status: VenueStatus;
  venue: string;
  venuePlaceId: string | null;
  venueAddress: string | null;
  area: string;
  areaPlaceId: string | null;
  postedAt: string | null;
  guestCount: number | null;
  budgetBooked: number | null;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  website: string;
  totalUsd: number | null;
  depositUsd: number | null;
  balanceDueOn: string;
  capacity: number | null;
  setting: "indoor" | "outdoor" | "both" | null;
  rainPlan: string;
  accessTime: string;
  endTime: string;
  rules: Partial<Record<VenueRuleKey, boolean | null>>;
  ceremonyElsewhere: boolean;
  ceremonyName: string;
  ceremonyPlaceId: string | null;
  ceremonyAddress: string | null;
  guestDirections: string;
  guestParking: string;
  guestAccessibility: string;
  notes: string;
};

const STATUS_LABELS: { value: VenueStatus; label: string }[] = [
  { value: "not_booked", label: "Not booked yet" },
  { value: "considering", label: "Considering" },
  { value: "booked", label: "Booked" },
];

const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const whole = (s: string) => (s.trim() && Number.isFinite(Number(s)) ? Math.round(Number(s)) : null);
const str = (n: number | null) => (n === null ? "" : String(n));

export default function VenueForm({ initial }: { initial: VenueFormInitial }) {
  const [status, setStatus] = useState<VenueStatus>(initial.status);
  const [venue, setVenue] = useState<PickedPlace>({ placeId: initial.venuePlaceId, text: initial.venue, sessionToken: null });
  const [area, setArea] = useState<PickedPlace>({ placeId: initial.areaPlaceId, text: initial.area, sessionToken: null });
  const [ceremony, setCeremony] = useState<PickedPlace>({ placeId: initial.ceremonyPlaceId, text: initial.ceremonyName, sessionToken: null });
  const [v, setV] = useState({
    contactName: initial.contactName,
    contactPhone: initial.contactPhone,
    contactEmail: initial.contactEmail,
    website: initial.website,
    totalUsd: str(initial.totalUsd),
    depositUsd: str(initial.depositUsd),
    balanceDueOn: initial.balanceDueOn,
    capacity: str(initial.capacity),
    rainPlan: initial.rainPlan,
    accessTime: initial.accessTime,
    endTime: initial.endTime,
    guestDirections: initial.guestDirections,
    guestParking: initial.guestParking,
    guestAccessibility: initial.guestAccessibility,
    notes: initial.notes,
  });
  const [setting, setSetting] = useState(initial.setting);
  const [rules, setRules] = useState(initial.rules);
  const [ceremonyElsewhere, setCeremonyElsewhere] = useState(initial.ceremonyElsewhere);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  // What's saved, for the Budget offer (it only shows for a saved, booked cost).
  const [saved, setSaved] = useState({ status: initial.status, total: initial.totalUsd, budget: initial.budgetBooked, name: initial.venue });
  const [budgetDismissed, setBudgetDismissed] = useState(false);

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setV((s) => ({ ...s, [k]: e.target.value }));

  const notBooked = status === "not_booked";
  const total = whole(v.totalUsd);
  const deposit = whole(v.depositUsd);
  const balance = total !== null ? total - (deposit ?? 0) : null;
  const capacity = whole(v.capacity);
  const overCapacity = capacity !== null && initial.guestCount !== null && initial.guestCount > capacity;
  const outdoors = setting === "outdoor" || setting === "both";

  function save() {
    setMessage(null);
    if (!notBooked && !venue.text.trim()) {
      setMessage({ tone: "bad", text: "Add the venue's name, or choose “Not booked yet”." });
      return;
    }
    const location = notBooked
      ? { venueNotBooked: true, area: area.text.trim(), areaPlaceId: area.placeId, placesSession: area.sessionToken }
      : { venue: venue.text.trim(), venuePlaceId: venue.placeId, placesSession: venue.sessionToken };
    const details = {
      status,
      contactName: v.contactName,
      contactPhone: v.contactPhone,
      contactEmail: v.contactEmail,
      website: v.website,
      totalUsd: total,
      depositUsd: deposit,
      balanceDueOn: v.balanceDueOn,
      capacity,
      setting,
      rainPlan: v.rainPlan,
      accessTime: v.accessTime,
      endTime: v.endTime,
      rules,
      ceremonyElsewhere,
      ceremonyName: ceremony.text,
      ceremonyPlaceId: ceremony.placeId,
      placesSession: ceremony.sessionToken,
      guestDirections: v.guestDirections,
      guestParking: v.guestParking,
      guestAccessibility: v.guestAccessibility,
      notes: v.notes,
    };
    start(async () => {
      const r = await saveVenueAction(location, details);
      if (!r.ok) {
        setMessage({ tone: "bad", text: r.error });
        return;
      }
      setSaved((s) => ({ ...s, status, total, name: notBooked ? "" : venue.text.trim() }));
      setBudgetDismissed(false);
      setMessage({
        tone: "ok",
        text: r.needBooked ? "Saved. Venue is marked booked on your checklist." : "Saved. Our Wedding shows the same venue.",
      });
    });
  }

  function addToBudget() {
    if (saved.total === null) return;
    const amount = saved.total;
    start(async () => {
      const r = await recordBookingAction({ category: "venue", amount, note: saved.name || undefined });
      if (!r.ok) setMessage({ tone: "bad", text: r.error });
      else {
        setSaved((s) => ({ ...s, budget: amount }));
        setMessage({ tone: "ok", text: `Added ${money(amount)} to your Budget as Venue booked.` });
      }
    });
  }

  const showBudgetOffer =
    !budgetDismissed && saved.status === "booked" && saved.total !== null && saved.total > 0 && saved.budget !== saved.total;

  return (
    <form
      className="mt-6 space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {/* 1. The venue — the same fields as Our Wedding. */}
      <section className={`${panelClasses} space-y-4 p-6`}>
        <h2 className="text-base font-semibold">The venue</h2>
        <div role="radiogroup" aria-label="Venue status" className="inline-flex rounded-lg border border-gray-200 p-1">
          {STATUS_LABELS.map((s) => (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={status === s.value}
              onClick={() => setStatus(s.value)}
              className={`rounded-md px-3 py-1.5 text-sm ${status === s.value ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        {notBooked ? (
          <div>
            <label htmlFor="venue-area" className={labelClasses}>
              Wedding area
            </label>
            <PlaceInput id="venue-area" kind="city" value={area} onChange={setArea} placeholder="Asheville, NC" />
          </div>
        ) : (
          <div>
            <label htmlFor="venue-name" className={labelClasses}>
              Venue name
            </label>
            <PlaceInput id="venue-name" value={venue} onChange={setVenue} placeholder="Crystal Ballroom" />
            {initial.venueAddress && venue.placeId === initial.venuePlaceId && (
              <p className="mt-1 text-xs text-gray-500">{initial.venueAddress}</p>
            )}
          </div>
        )}
        <p className="text-xs text-gray-500">
          Vendors use this to check if they travel to your wedding.
          {initial.postedAt && " If it changes, vendors who haven't sent an estimate yet are checked again."}
        </p>
        {!notBooked && (
          <div>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={ceremonyElsewhere} onChange={(e) => setCeremonyElsewhere(e.target.checked)} />
              The ceremony is somewhere else
            </label>
            {ceremonyElsewhere && (
              <div className="mt-3">
                <label htmlFor="ceremony-place" className={labelClasses}>
                  Ceremony location
                </label>
                <PlaceInput id="ceremony-place" value={ceremony} onChange={setCeremony} placeholder="St. Mary's Chapel" />
                {initial.ceremonyAddress && ceremony.placeId === initial.ceremonyPlaceId && (
                  <p className="mt-1 text-xs text-gray-500">{initial.ceremonyAddress}</p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Contact */}
      <section className={`${panelClasses} p-6`}>
        <h2 className="text-base font-semibold">Contact</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Contact name">
            <input className={fieldClasses} value={v.contactName} onChange={set("contactName")} maxLength={120} placeholder="Dana, events manager" />
          </Field>
          <Field label="Phone">
            <input type="tel" className={fieldClasses} value={v.contactPhone} onChange={set("contactPhone")} maxLength={40} />
          </Field>
          <Field label="Email">
            <input type="email" className={fieldClasses} value={v.contactEmail} onChange={set("contactEmail")} maxLength={254} />
          </Field>
          <Field label="Website">
            <input className={fieldClasses} value={v.website} onChange={set("website")} maxLength={500} placeholder="crystalballroom.com" />
          </Field>
        </div>
        <ContactLinks phone={initial.contactPhone} email={initial.contactEmail} website={initial.website} />
      </section>

      {/* 3. Cost & payments */}
      <section className={`${panelClasses} p-6`}>
        <h2 className="text-base font-semibold">Cost &amp; payments</h2>
        <p className="mt-1 text-xs text-gray-500">For your records. Knotly doesn&apos;t take payments.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Total cost (USD)">
            <input inputMode="numeric" className={fieldClasses} value={v.totalUsd} onChange={set("totalUsd")} placeholder="12000" />
          </Field>
          <Field label="Deposit paid (USD)">
            <input inputMode="numeric" className={fieldClasses} value={v.depositUsd} onChange={set("depositUsd")} placeholder="3000" />
          </Field>
          <div>
            <span className={labelClasses}>Balance</span>
            <p className={`text-sm ${balance !== null && balance < 0 ? "text-red-600" : "text-gray-900"}`}>
              {balance === null ? "—" : balance < 0 ? "The deposit is more than the total." : money(balance)}
            </p>
          </div>
          <Field label="Balance due">
            <input type="date" className={fieldClasses} value={v.balanceDueOn} onChange={set("balanceDueOn")} />
          </Field>
        </div>
        {showBudgetOffer && saved.total !== null && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg bg-gray-50 p-3 text-sm">
            <span>Add {money(saved.total)} to your Budget as Venue booked?</span>
            <Button type="button" variant="outline" onClick={addToBudget} disabled={pending}>
              Add to Budget
            </Button>
            <button type="button" className="text-gray-500 hover:text-gray-700" onClick={() => setBudgetDismissed(true)}>
              Not now
            </button>
          </div>
        )}
      </section>

      {/* 4. Details & rules */}
      <section className={`${panelClasses} p-6`}>
        <h2 className="text-base font-semibold">Details &amp; rules</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Guest capacity">
            <input inputMode="numeric" className={fieldClasses} value={v.capacity} onChange={set("capacity")} placeholder="150" />
            {overCapacity && (
              <p className="mt-1 text-xs text-amber-700">
                Your guest count ({initial.guestCount}) is over this venue&apos;s capacity ({capacity}).
              </p>
            )}
          </Field>
          <div>
            <span className={labelClasses}>Setting</span>
            <div className="flex gap-4 text-sm text-gray-700">
              {(["indoor", "outdoor", "both"] as const).map((s) => (
                <label key={s} className="flex items-center gap-1.5 capitalize">
                  <input type="radio" name="venue-setting" checked={setting === s} onChange={() => setSetting(s)} />
                  {s}
                </label>
              ))}
            </div>
          </div>
          {outdoors && (
            <div className="sm:col-span-2">
              <Field label="Rain plan">
                <textarea className={fieldClasses} rows={2} maxLength={1000} value={v.rainPlan} onChange={set("rainPlan")} placeholder="Tent on the lawn, or the indoor hall" />
              </Field>
            </div>
          )}
          <Field label="Vendor access from">
            <input type="time" className={fieldClasses} value={v.accessTime} onChange={set("accessTime")} />
          </Field>
          <Field label="Must end by">
            <input type="time" className={fieldClasses} value={v.endTime} onChange={set("endTime")} />
          </Field>
        </div>
        <div className="mt-5 space-y-2">
          <span className={labelClasses}>Venue rules</span>
          {VENUE_RULES.map((r) => (
            <div key={r.key} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-gray-700">{r.label}</span>
              <div className="inline-flex rounded-lg border border-gray-200 p-0.5">
                {([
                  [true, "Yes"],
                  [false, "No"],
                  [null, "Not sure"],
                ] as const).map(([value, label]) => {
                  const current = rules[r.key] ?? null;
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={current === value}
                      onClick={() => setRules((s) => ({ ...s, [r.key]: value }))}
                      className={`rounded-md px-2.5 py-1 text-xs ${current === value ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-5">
          <Field label="Notes">
            <textarea className={fieldClasses} rows={4} maxLength={2000} value={v.notes} onChange={set("notes")} placeholder="Parking, getting-ready rooms, décor rules…" />
          </Field>
        </div>
      </section>

      {/* 5. Guest Information — for guests finding and getting into the venue. */}
      <section className={`${panelClasses} space-y-5 p-6`}>
        <h2 className="text-base font-semibold">Guest Information</h2>
        <GuestField
          icon="directions"
          label="Directions & Special Instructions"
          hint="Helpful tips for guests finding the venue or specific areas"
          value={v.guestDirections}
          onChange={set("guestDirections")}
          placeholder="The main entrance is on Garden Lane. Look for the white stone pillars."
        />
        <GuestField
          icon="parking"
          label="Parking Information"
          value={v.guestParking}
          onChange={set("guestParking")}
          placeholder="Complimentary valet parking available for all guests."
        />
        <GuestField
          icon="accessibility"
          label="Accessibility Information"
          value={v.guestAccessibility}
          onChange={set("guestAccessibility")}
          placeholder="Wheelchair accessible with ramps at all entrances."
        />
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Link href="/client/dashboard/our-wedding" className="text-sm text-gray-600 hover:text-gray-900">
          Back to Our Wedding
        </Link>
        {message && (
          <p role="status" className={`text-sm ${message.tone === "ok" ? "text-green-700" : "text-red-600"}`}>
            {message.text}
          </p>
        )}
      </div>
    </form>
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

// lucide "navigation", "car", "accessibility" outlines (24×24, stroke).
const GUEST_ICONS = {
  directions: <path d="M3 11 22 2l-9 19-2-8-8-2Z" />,
  parking: (
    <>
      <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
      <circle cx="7" cy="17" r="2" />
      <path d="M9 17h6" />
      <circle cx="17" cy="17" r="2" />
    </>
  ),
  accessibility: (
    <>
      <circle cx="16" cy="4" r="1" />
      <path d="m18 19 1-7-6 1" />
      <path d="m5 8 3-3 5.5 3-2.36 3.5" />
      <path d="M4.24 14.5a5 5 0 0 0 6.88 6" />
      <path d="M13.76 17.5a5 5 0 0 0-6.88-6" />
    </>
  ),
};

function GuestField({
  icon,
  label,
  hint,
  value,
  onChange,
  placeholder,
}: {
  icon: keyof typeof GUEST_ICONS;
  label: string;
  hint?: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  placeholder: string;
}) {
  return (
    <label className="block">
      <span className={`${labelClasses} flex items-center gap-2`}>
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {GUEST_ICONS[icon]}
        </svg>
        {label}
      </span>
      <textarea className={fieldClasses} rows={3} maxLength={1000} value={value} onChange={onChange} placeholder={placeholder} />
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </label>
  );
}

/** Saved contact details as quick links. */
function ContactLinks({ phone, email, website }: { phone: string; email: string; website: string }) {
  const href = website && (/^https?:\/\//i.test(website) ? website : `https://${website}`);
  if (!phone && !email && !website) return null;
  return (
    <p className="mt-3 flex flex-wrap gap-4 text-sm">
      {phone && (
        <a className="text-cyan-700 hover:underline" href={`tel:${phone.replace(/[^\d+]/g, "")}`}>
          Call
        </a>
      )}
      {email && (
        <a className="text-cyan-700 hover:underline" href={`mailto:${email}`}>
          Email
        </a>
      )}
      {href && (
        <a className="text-cyan-700 hover:underline" href={href} target="_blank" rel="noopener noreferrer">
          Website
        </a>
      )}
    </p>
  );
}
