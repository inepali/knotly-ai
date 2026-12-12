// src/components/requests/RequestForm.tsx — the couple's request to one vendor (client-direct-request-spec.md §1–2).
// Terms (package, hours or an offer) make it a direct request; empty terms send the couple to the
// estimate path. The low-offer warning is advice only and never blocks sending.
"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buttonClasses, fieldClasses, hintClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { checkOfferAction, sendRequestAction } from "@/app/client/dashboard/requests/actions";
import { dollars, lowOfferLines, type OfferCheck } from "@/lib/direct-requests";

type Pkg = { id: string; name: string; price: number; hours: number | null };

export default function RequestForm({
  vendor,
  hourly,
  packages,
  preselectPackage,
  wedding,
}: {
  vendor: { id: string; name: string; category: string };
  hourly: boolean;
  packages: Pkg[];
  preselectPackage: string | null;
  wedding: { date: string; venue: string; venuePlaceId: string | null; guestCount: number | null; metro: string | null; metroLabel: string | null };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [date, setDate] = useState(wedding.date);
  const [venue, setVenue] = useState(wedding.venue);
  const [guests, setGuests] = useState(wedding.guestCount?.toString() ?? "");
  const [pkg, setPkg] = useState(preselectPackage && packages.some((p) => p.id === preselectPackage) ? preselectPackage : "");
  const [hours, setHours] = useState("");
  const [offer, setOffer] = useState("");
  const [details, setDetails] = useState("");
  const [check, setCheck] = useState<OfferCheck | null>(null);

  const hoursN = hours.trim() ? Number(hours) : null;
  const offerN = offer.trim() ? Math.round(Number(offer.replace(/[$,\s]/g, ""))) : null;
  const terms = !!pkg || hoursN != null || offerN != null;

  // Ask the server for the market comparison once typing settles.
  useEffect(() => {
    if (offerN == null || !Number.isFinite(offerN) || offerN <= 0) return;
    const t = setTimeout(async () => {
      setCheck(await checkOfferAction({ vendorId: vendor.id, metro: wedding.metro, hours: hoursN, offer: offerN }));
    }, 400);
    return () => clearTimeout(t);
  }, [offerN, hoursN, vendor.id, wedding.metro]);

  const warning = useMemo(
    () => lowOfferLines(offerN != null && offerN > 0 ? check : null, { category: vendor.category, vendorName: vendor.name, offer: offerN, hours: hoursN, metroLabel: wedding.metroLabel }),
    [check, vendor.category, vendor.name, offerN, hoursN, wedding.metroLabel]
  );

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!terms) {
      // No terms: the existing estimate path (post the wedding for this category).
      router.push(`/client/dashboard/our-wedding?need=${encodeURIComponent(vendor.category)}`);
      return;
    }
    if (hoursN != null && (!Number.isFinite(hoursN) || hoursN <= 0 || hoursN > 24)) return setError("Hours must be between 0.5 and 24.");
    if (offerN != null && (!Number.isFinite(offerN) || offerN <= 0)) return setError("Enter your offer in whole dollars.");
    const guestN = guests.trim() ? Number(guests) : undefined;
    start(async () => {
      const r = await sendRequestAction({
        vendorId: vendor.id,
        eventDate: date,
        venue: venue || undefined,
        venuePlaceId: venue === wedding.venue ? wedding.venuePlaceId ?? undefined : undefined,
        guestCount: guestN != null && Number.isInteger(guestN) ? guestN : undefined,
        packageId: pkg || undefined,
        hours: hoursN ?? undefined,
        offer: offerN ?? undefined,
        details: details || undefined,
      });
      if (!r.ok) return setError(r.error);
      router.push("/client/dashboard/our-wedding?sent=request#requests");
    });
  }

  return (
    <form onSubmit={submit} className={`${panelClasses} space-y-5 p-6`}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="rq-date" className={labelClasses}>
            Wedding date
          </label>
          <input id="rq-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={fieldClasses} />
        </div>
        <div>
          <label htmlFor="rq-guests" className={labelClasses}>
            Guests
          </label>
          <input id="rq-guests" type="number" min={0} max={5000} inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value)} className={fieldClasses} />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="rq-venue" className={labelClasses}>
            Venue or location
          </label>
          <input id="rq-venue" required maxLength={200} value={venue} onChange={(e) => setVenue(e.target.value)} className={fieldClasses} />
        </div>
      </div>

      <fieldset className="space-y-4 rounded-xl border border-gray-200 p-4">
        <legend className="px-1 text-sm font-semibold text-gray-900">Your terms (optional)</legend>
        <p className={hintClasses}>Leave this empty to ask {vendor.name} for an estimate instead.</p>
        {packages.length > 0 && (
          <div>
            <label htmlFor="rq-package" className={labelClasses}>
              Package
            </label>
            <select id="rq-package" value={pkg} onChange={(e) => setPkg(e.target.value)} className={fieldClasses}>
              <option value="">No package / custom</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {dollars(p.price)}
                  {p.hours ? ` · ${p.hours} hrs` : ""}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {hourly && (
            <div>
              <label htmlFor="rq-hours" className={labelClasses}>
                Hours of coverage
              </label>
              <input id="rq-hours" type="number" min={0.5} max={24} step={0.5} inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} className={fieldClasses} />
            </div>
          )}
          <div>
            <label htmlFor="rq-offer" className={labelClasses}>
              Your offer (USD)
            </label>
            <input id="rq-offer" inputMode="numeric" placeholder="e.g. 2500" value={offer} onChange={(e) => setOffer(e.target.value)} className={fieldClasses} />
          </div>
        </div>
        {warning.length > 0 && (
          <div role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            {warning.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        )}
        <div>
          <label htmlFor="rq-details" className={labelClasses}>
            Details
          </label>
          <textarea id="rq-details" rows={4} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} className={fieldClasses} />
          <p className={hintClasses}>Phone numbers, emails and links are hidden until you connect.</p>
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClasses("primary", "lg")}>
          {pending ? "Sending…" : terms ? "Send request" : "Ask for an estimate"}
        </button>
        <Link href="/client/dashboard/our-wedding" className="text-sm text-gray-600 underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
