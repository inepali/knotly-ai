// src/components/dashboard/CoverageAreasSection.tsx — Business page → "Additional coverage areas"
// (vendor-coverage-areas-spec.md §1). The home base above it stays free; each extra city or metro is
// a monthly add-on. Prices come from the server (Admin → Pricing); nothing here hard-codes an amount.
"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonClasses, fieldClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import PlaceInput, { type PickedPlace } from "@/components/ui/PlaceInput";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { usd } from "@/lib/lead-fee";
import {
  addCoverageAreaAction,
  keepCoverageAreaAction,
  openCoverageBillingAction,
  removeCoverageAreaAction,
} from "@/app/vendor/dashboard/actions";

type Price = { list_price_cents: number; discount_pct: number; price_cents: number };
export type CoverageAreaView = {
  id: string;
  kind: "city" | "metro";
  label: string;
  radius_miles: number | null;
  status: "pending" | "active" | "ending" | "ended";
  list_price_cents: number;
  discount_pct: number;
  price_cents: number;
  granted_by: string | null;
  ends_at: string | null;
};
export type CoverageSectionProps = {
  homeSummary: string; // "Charlotte, NC home base (60 + 40 mi)"
  areas: CoverageAreaView[];
  metroChoices: { slug: string; label: string; covers: string[]; price: Price }[];
  cityDefaultPrice: Price | null;
  settings: { maxAreas: number; cityMaxRadius: number; founderDiscountPct: number };
  isFounder: boolean;
  hasBilling: boolean;
  subscription: { status: string; periodEnd: string | null; paused: boolean } | null;
  monthlyCents: number;
  notice?: "added" | "canceled" | null;
};

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" }) : "";

function PriceTag({ p, granted }: { p: Pick<Price, "list_price_cents" | "discount_pct" | "price_cents">; granted?: boolean }) {
  if (granted) return <span className="text-emerald-700">Included free</span>;
  return (
    <span>
      {p.discount_pct > 0 && <s className="mr-1 text-gray-400">{usd(p.list_price_cents)}</s>}
      {usd(p.price_cents)}/month
      {p.discount_pct > 0 && <span className="ml-1 text-xs font-medium text-violet-700">Founder</span>}
    </span>
  );
}

export default function CoverageAreasSection(props: CoverageSectionProps) {
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirm();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    props.notice === "added" ? "Payment received. Your new area turns on in a moment." : props.notice === "canceled" ? "Checkout canceled. Nothing was added." : ""
  );
  const [open, setOpen] = useState(false);

  const billed = props.areas.filter((a) => !a.granted_by);
  const full = props.areas.length >= props.settings.maxAreas;
  const live = props.areas.filter((a) => a.status === "active" || a.status === "ending");
  const summary = [props.homeSummary, ...live.map((a) => (a.kind === "city" ? `${a.label} (${a.radius_miles} mi)` : a.label))].join(", ");

  const remove = async (a: CoverageAreaView) => {
    const until = props.subscription?.periodEnd ? day(props.subscription.periodEnd) : "the end of this billing period";
    const ok = await confirm({
      title: `Remove ${a.label}?`,
      message: a.granted_by
        ? "This area was included free. It ends now."
        : `It stays active until ${until}, the end of this billing period. You won't be charged for it after that. No partial refund.`,
      confirmLabel: "Remove area",
      tone: "danger",
    });
    if (!ok) return;
    setError("");
    setNotice("");
    start(async () => {
      const r = await removeCoverageAreaAction(a.id);
      if (!r.ok) setError(r.error);
      else {
        setNotice(r.endsAt ? `${a.label} stays active until ${day(r.endsAt)}.` : `${a.label} removed.`);
        router.refresh();
      }
    });
  };

  const keep = (a: CoverageAreaView) => {
    setError("");
    setNotice("");
    start(async () => {
      const r = await keepCoverageAreaAction(a.id);
      if (!r.ok) setError(r.error);
      else {
        setNotice(`${a.label} stays on your plan.`);
        router.refresh();
      }
    });
  };

  const billing = () => {
    setError("");
    start(async () => {
      const r = await openCoverageBillingAction();
      if (r.ok) window.location.assign(r.url);
      else setError(r.error);
    });
  };

  return (
    <section id="coverage-areas" className={`${panelClasses} mt-6 scroll-mt-6 space-y-4 p-6`} aria-labelledby="coverage-title">
      <div>
        <h2 id="coverage-title" className="text-base font-semibold">
          Additional coverage areas
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          Your home base above is free. Add another city or a Knotly metro to get leads there as normal, in-area leads, and show
          up on that metro&apos;s listing pages. Each area is billed monthly.
        </p>
      </div>

      {props.subscription?.paused && (
        <p role="alert" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Your last coverage payment didn&apos;t go through, so your added areas are paused. Your home base still works.{" "}
          <button type="button" onClick={billing} className="font-medium underline">
            Update your card
          </button>{" "}
          to turn them back on.
        </p>
      )}

      {props.areas.length === 0 ? (
        <p className="text-sm text-gray-600">No added areas yet.</p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
          {props.areas.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
              <span className="font-medium">{a.kind === "city" ? `${a.label} · ${a.radius_miles} mi` : a.label}</span>
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{a.kind === "city" ? "City" : "Metro"}</span>
              <span className="text-xs text-gray-600">
                {a.status === "ending"
                  ? `Ends ${day(a.ends_at)}`
                  : a.status === "pending"
                    ? "Waiting for payment"
                    : props.subscription?.paused && !a.granted_by
                      ? "Paused (payment failed)"
                      : "Active"}
              </span>
              <span className="ml-auto text-gray-800">
                <PriceTag p={a} granted={!!a.granted_by} />
              </span>
              {a.status === "ending" ? (
                <button type="button" disabled={pending} onClick={() => keep(a)} className={buttonClasses("outline", "sm")}>
                  Keep it
                </button>
              ) : (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => remove(a)}
                  className="rounded-lg px-2 py-1 text-sm text-red-700 hover:bg-red-50 disabled:opacity-40"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <p className="text-sm text-gray-700">
        <span className="font-medium">You get leads in:</span> {summary}.
      </p>
      {billed.length > 0 && (
        <p className="text-sm text-gray-700">
          Coverage areas: <span className="font-medium">{usd(props.monthlyCents)}/month</span>
          {props.subscription?.periodEnd ? `, renews ${day(props.subscription.periodEnd)}` : ""}.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending || full}
          onClick={() => setOpen(true)}
          className={buttonClasses("primary", "md")}
        >
          Add area
        </button>
        {props.hasBilling && billed.length > 0 && (
          <button type="button" disabled={pending} onClick={billing} className={buttonClasses("outline", "md")}>
            Manage billing
          </button>
        )}
        {full && <span className="text-xs text-gray-600">You can have up to {props.settings.maxAreas} added areas.</span>}
        {notice && <p className="text-sm text-emerald-700">{notice}</p>}
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
      </div>

      <AddAreaDialog
        open={open}
        onClose={() => setOpen(false)}
        props={props}
        onAdded={(label) => {
          setOpen(false);
          setNotice(`${label} added. You'll get leads there from now on.`);
          router.refresh();
        }}
      />
      {confirmDialog}
    </section>
  );
}

function AddAreaDialog({
  open,
  onClose,
  onAdded,
  props,
}: {
  open: boolean;
  onClose: () => void;
  onAdded: (label: string) => void;
  props: CoverageSectionProps;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"metro" | "city">(props.metroChoices.length ? "metro" : "city");
  const [metro, setMetro] = useState(props.metroChoices[0]?.slug ?? "");
  const [city, setCity] = useState<PickedPlace>({ placeId: null, text: "", sessionToken: null });
  const [radius, setRadius] = useState(Math.min(30, props.settings.cityMaxRadius));
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  // Set when the server's price differs from the one shown (e.g. a city inside a priced metro).
  const [confirmed, setConfirmed] = useState<{ key: string; cents: number } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    else if (!open && el.open) el.close();
  }, [open]);

  const picked = props.metroChoices.find((m) => m.slug === metro);
  const choiceKey = tab === "metro" ? `metro:${metro}` : `city:${city.placeId ?? ""}`;
  const serverPrice = confirmed?.key === choiceKey ? confirmed.cents : null;
  // A city's exact price depends on the metro it falls in; the server checks it before adding.
  const shown = tab === "metro" ? picked?.price : props.cityDefaultPrice;
  const price = shown && serverPrice != null ? { list_price_cents: serverPrice, discount_pct: 0, price_cents: serverPrice } : shown;
  const firstBilled = !props.areas.some((a) => !a.granted_by && a.status !== "pending") || !props.subscription;

  const submit = () => {
    setError("");
    if (tab === "metro" && !picked) return setError("Pick a metro.");
    if (tab === "city" && !city.placeId) return setError("Pick the city from the list.");
    start(async () => {
      const expectedPriceCents = price?.price_cents;
      const r = await addCoverageAreaAction(
        tab === "metro"
          ? { kind: "metro", metroSlug: metro, expectedPriceCents }
          : { kind: "city", placeId: city.placeId!, placesSession: city.sessionToken, radiusMiles: radius, expectedPriceCents }
      );
      if (!r.ok) {
        const real = r as { priceCents?: number; label?: string };
        if (r.error === "PRICE_CHANGED" && typeof real.priceCents === "number") {
          setConfirmed({ key: choiceKey, cents: real.priceCents });
          return setError(`${real.label || "This area"} is ${usd(real.priceCents)}/month. Tap Add area again to confirm.`);
        }
        return setError(r.error);
      }
      if (r.url) window.location.assign(r.url); // first area: Stripe Checkout
      else onAdded(r.label);
    });
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="add-area-title"
      className="m-auto w-full max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40"
    >
      <div className="flex max-h-[90vh] flex-col">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 id="add-area-title" className="text-lg font-semibold">
            Add a coverage area
          </h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1 text-gray-500 hover:bg-gray-100">
            ✕
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          <div role="tablist" className="flex gap-2">
            {(["metro", "city"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={buttonClasses(tab === t ? "primary" : "outline", "sm")}
              >
                {t === "metro" ? "Metro" : "City"}
              </button>
            ))}
          </div>

          {tab === "metro" ? (
            props.metroChoices.length ? (
              <fieldset className="space-y-2">
                <legend className={labelClasses}>Knotly metro</legend>
                {props.metroChoices.map((m) => (
                  <label key={m.slug} className="flex items-start gap-2 rounded-xl border p-3 text-sm has-[:checked]:border-violet-500">
                    <input type="radio" name="metro" className="mt-1" checked={metro === m.slug} onChange={() => setMetro(m.slug)} />
                    <span className="flex-1">
                      <span className="font-medium">{m.label}</span>
                      {m.covers.length > 0 && <span className="block text-xs text-gray-600">{m.covers.join(", ")}</span>}
                    </span>
                    <span className="text-gray-800">
                      <PriceTag p={m.price} />
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <p className="text-sm text-gray-600">You already cover every metro Knotly offers. Try a city instead.</p>
            )
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="coverage-city" className={labelClasses}>
                  City
                </label>
                <PlaceInput id="coverage-city" kind="city" value={city} onChange={setCity} placeholder="Asheville, NC" />
              </div>
              <label className="block">
                <span className={labelClasses}>Radius: {radius} mi</span>
                <input
                  type="range"
                  min={10}
                  max={props.settings.cityMaxRadius}
                  step={5}
                  value={radius}
                  onChange={(e) => setRadius(Number(e.target.value))}
                  className={`${fieldClasses} p-0`}
                />
                <span className="mt-1 block text-xs text-gray-500">Measured from the city&apos;s center. Added areas have no extra reach.</span>
              </label>
            </div>
          )}

          {price && (
            <p className="rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-800">
              Adds <PriceTag p={price} />
              {tab === "city" && serverPrice == null ? " (a city inside a Knotly metro can be priced for that metro; we'll check before adding)" : ""}.{" "}
              {firstBilled
                ? "You'll pay in Stripe Checkout."
                : "The rest of this billing period is charged to your card on file now."}{" "}
              Removing an area later takes effect at the end of the billing period, with no partial refund.
            </p>
          )}
          {props.isFounder && props.settings.founderDiscountPct > 0 && (
            <p className="text-xs text-violet-700">Founder Member: {props.settings.founderDiscountPct}% off every coverage area.</p>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t px-5 py-3">
          <button type="button" onClick={onClose} className={buttonClasses("outline", "md")}>
            Cancel
          </button>
          <button type="button" disabled={pending} onClick={submit} className={buttonClasses("primary", "md")}>
            {pending ? "Adding…" : "Add area"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
