// src/components/dashboard/ServiceAreaForm.tsx — Business page: where the vendor is based, how far
// they usually go (primary coverage), how much farther they'll look at leads (extra reach), and the
// fixed fees added to estimates past primary coverage. Spec: vendor-service-area-spec.md.
"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { fieldClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import PlaceInput, { type PickedPlace } from "@/components/ui/PlaceInput";
import { saveServiceAreaAction } from "@/app/vendor/dashboard/actions";
import { useAction, wholeNumber } from "./useAction";

export type ServiceAreaInitial = {
  homeCity: string;
  homePlaceId: string | null;
  primaryMiles: number;
  extraReachMiles: number;
  travelFee: number | null; // whole dollars
  accommodationFee: number | null;
  accommodationAfterMiles: number | null;
};

const num = (n: number | null) => (n == null ? "" : String(n));
const digits = (s: string) => s.replace(/[^0-9]/g, "");

export default function ServiceAreaForm({ initial, fallbackCity }: { initial: ServiceAreaInitial; fallbackCity: string | null }) {
  const [home, setHome] = useState<PickedPlace>({ placeId: initial.homePlaceId, text: initial.homeCity, sessionToken: null });
  const [primary, setPrimary] = useState(String(initial.primaryMiles));
  const [extra, setExtra] = useState(String(initial.extraReachMiles));
  const [travel, setTravel] = useState(num(initial.travelFee));
  const [accommodation, setAccommodation] = useState(num(initial.accommodationFee));
  const [after, setAfter] = useState(num(initial.accommodationAfterMiles));
  const save = useAction();

  const p = wholeNumber(primary) ?? 0;
  const total = p + (wholeNumber(extra) ?? 0);
  const city = home.text.trim() || fallbackCity || "your city";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    save.run(
      () =>
        saveServiceAreaAction({
          homeCity: home.text.trim() || undefined,
          homePlaceId: home.placeId,
          placesSession: home.sessionToken,
          primaryMiles: wholeNumber(primary) ?? 0,
          extraReachMiles: wholeNumber(extra) ?? 0,
          travelFee: wholeNumber(travel) ?? null,
          accommodationFee: wholeNumber(accommodation) ?? null,
          accommodationAfterMiles: wholeNumber(after) ?? null,
        }),
      undefined,
      "Saved."
    );
  }

  return (
    <form id="service-area" onSubmit={submit} className={`${panelClasses} mt-6 scroll-mt-6 space-y-5 p-6`}>
      <div>
        <h2 className="text-base font-semibold">Service area</h2>
        <p className="mt-1 text-sm text-gray-600">
          Distance is measured from your city&apos;s center to the couple&apos;s venue (or their wedding area if the venue
          isn&apos;t booked yet).
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <label htmlFor="home-city" className={labelClasses}>
            Home city
          </label>
          <PlaceInput id="home-city" kind="city" value={home} onChange={setHome} placeholder={fallbackCity ?? "Charlotte, NC"} />
          {!home.placeId && (
            <p className="mt-1 text-xs text-gray-500">
              Pick your city from the list. Until then we measure from {fallbackCity ?? "your listing city"}.
            </p>
          )}
        </div>
        <label className="block">
          <span className={labelClasses}>Primary coverage (miles)</span>
          <input inputMode="numeric" className={fieldClasses} value={primary} onChange={(e) => setPrimary(digits(e.target.value))} />
        </label>
        <label className="block">
          <span className={labelClasses}>Extra reach (miles)</span>
          <input inputMode="numeric" className={fieldClasses} value={extra} onChange={(e) => setExtra(digits(e.target.value))} />
        </label>
        <div className="flex items-end">
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">
            Total reach: <strong>{total} mi</strong>
          </p>
        </div>
      </div>
      <p className="text-sm text-gray-700">
        You&apos;ll get leads up to <strong>{total} mi</strong> from {city}.
        {(wholeNumber(extra) ?? 0) > 0
          ? ` Leads past ${p} mi are flagged as out of area: you decide whether to send an estimate, and passing is free.`
          : " Set extra reach above 0 to also see weddings a little farther away."}
      </p>

      <div className="border-t border-gray-100 pt-5">
        <h3 className="text-sm font-semibold">Fees past your primary coverage</h3>
        <p className="mt-1 text-sm text-gray-600">
          Travel within {p || "your"} mi is free. Weddings farther away get these added to your estimate as separate lines.
          Couples see them when they open your estimate. Leave blank for none.
        </p>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className={labelClasses}>Travel fee ($)</span>
            <input inputMode="numeric" className={fieldClasses} value={travel} onChange={(e) => setTravel(digits(e.target.value))} placeholder="None" />
          </label>
          <label className="block">
            <span className={labelClasses}>Accommodation ($)</span>
            <input
              inputMode="numeric"
              className={fieldClasses}
              value={accommodation}
              onChange={(e) => setAccommodation(digits(e.target.value))}
              placeholder="None"
            />
          </label>
          <label className="block">
            <span className={labelClasses}>Accommodation after (miles)</span>
            <input
              inputMode="numeric"
              className={fieldClasses}
              value={after}
              onChange={(e) => setAfter(digits(e.target.value))}
              placeholder={String(p || 60)}
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          One fixed travel fee, the same for any wedding past {p || "your primary"} mi. You can change either fee on a single estimate.
        </p>
      </div>

      {save.error && (
        <p role="alert" className="text-sm text-red-700">
          {save.error}
        </p>
      )}
      {save.notice && <p className="text-sm text-emerald-700">{save.notice}</p>}
      <Button type="submit" color="gray" disabled={save.pending}>
        {save.pending ? "Saving…" : "Save service area"}
      </Button>
    </form>
  );
}
