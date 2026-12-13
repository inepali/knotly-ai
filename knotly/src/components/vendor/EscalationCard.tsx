// src/components/vendor/EscalationCard.tsx
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { fieldClasses, labelClasses, buttonClasses } from "@/components/ui/fields";
import { leadFeeText } from "@/lib/lead-fee";

export type EscalationArea = {
  miles: number;
  inArea: boolean;
  primaryMiles: number;
  reachMiles: number;
  homeCity: string | null;
  /** Set when a paid coverage area matched (vendor-coverage-areas-spec.md §6). */
  zoneLabel?: string | null;
};

/**
 * "38 mi from you": green within primary coverage, amber in extra reach. Vendors only.
 * Matched through a paid coverage area: "12 mi · Columbia, SC metro" (measured from that area).
 */
export function DistanceChip({ miles, inArea, zoneLabel }: { miles: number; inArea: boolean; zoneLabel?: string | null }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
        inArea ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
      }`}
    >
      {zoneLabel ? `${Math.round(miles)} mi · ${zoneLabel}` : `${Math.round(miles)} mi from you`}
    </span>
  );
}

const money = (s: string) => (s.trim() === "" ? null : Math.max(0, Math.round(Number(s))) || null);

export default function EscalationCard({
  esc,
  coupleMessage,
  area,
  defaultFees,
  canPass = false,
  leadFeeCents = null,
}: {
  esc: {
    id: string;
    reason: string;
    decision: { message: string; responseType: string; citedInstruction?: string | null };
    total: number | null;
    status: string;
  };
  coupleMessage: string;
  /** How far the wedding is, when known. */
  area?: EscalationArea | null;
  /** The vendor's travel / accommodation fee for this wedding (whole dollars), from Service area. */
  defaultFees?: { travel: number | null; accommodation: number | null };
  /** A posted wedding: "Pass" frees the slot for the next vendor, at no cost. */
  canPass?: boolean;
  /** The vendor's current lead fee (Admin → Pricing); null when unknown. */
  leadFeeCents?: number | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "edit" | "guide">("view");
  const outOfArea = !!area && !area.inArea;
  const isQuote = esc.decision.responseType === "quote";
  const [travel, setTravel] = useState(defaultFees?.travel?.toString() ?? "");
  const [accommodation, setAccommodation] = useState(defaultFees?.accommodation?.toString() ?? "");
  const [confirming, setConfirming] = useState<null | { body: object; label: string }>(null);
  // Out-of-area estimates carry the fees the vendor sees on screen.
  const withFees = (body: object) =>
    outOfArea && isQuote ? { ...body, fees: { travel: money(travel), accommodation: money(accommodation) } } : body;
  // Sending an estimate for a far wedding: one more tap that says what it costs.
  const send = (body: object, label: string) =>
    outOfArea && isQuote ? setConfirming({ body: withFees(body), label }) : resolve(body, label);
  const [text, setText] = useState(esc.decision.message);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");

  async function resolve(body: object, label: string) {
    setError("");
    const res = await fetch(`/api/escalations/${esc.id}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      // e.g. 402: not enough balance for the lead fee; the card stays so they can retry
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setError(j.error ?? "Something went wrong");
      return;
    }
    setDone(label);
    router.refresh(); // update the Leads count
  }
  if (done)
    return (
      <div className="rounded-2xl border p-4 text-sm text-emerald-700">
        ✓ {done}
      </div>
    );

  return (
    <div className="space-y-3 rounded-2xl border p-4">
      {area && (
        outOfArea ? (
          <p role="note" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="mr-1 inline size-4 -translate-y-px"><path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg><strong>Outside your primary area</strong>: {Math.round(area.miles)} mi
            {area.homeCity ? ` from ${area.homeCity}` : " from you"} (you cover {area.primaryMiles}, reach up to{" "}
            {area.reachMiles}). Send an estimate with your travel fees, or pass for free.
          </p>
        ) : (
          <DistanceChip miles={area.miles} inArea zoneLabel={area.zoneLabel} />
        )
      )}
      <p className="text-xs font-medium text-amber-700">
        {esc.status === "reminded" ? "⏰ Waiting over 2h · " : ""}
        {esc.reason}
      </p>
      {esc.decision.citedInstruction && (
        <p className="text-xs text-gray-600">
          Because of your note: <em>&ldquo;{esc.decision.citedInstruction}&rdquo;</em>{" "}
          <Link href="/vendor/dashboard/agent" className="text-cyan-700 underline">
            Edit note
          </Link>
        </p>
      )}
      <blockquote className="border-l-2 pl-3 text-sm text-gray-600">
        {coupleMessage}
      </blockquote>
      <div className="rounded-xl bg-gray-50 p-3 text-sm">
        <p className="mb-1 text-xs text-gray-500">
          Your agent suggests ({esc.decision.responseType}
          {esc.total != null && `, estimate $${esc.total.toLocaleString()}`}):
        </p>
        {mode === "view" ? (
          <p className="whitespace-pre-wrap">{esc.decision.message}</p>
        ) : (
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            placeholder={
              mode === "guide"
                ? "e.g. Offer 6 hours at $3,600 without the album"
                : ""
            }
            className={fieldClasses}
          />
        )}
      </div>
      {outOfArea && isQuote && (
        <div className="grid gap-3 rounded-xl border border-amber-100 p-3 text-sm sm:grid-cols-2">
          <label className="block">
            <span className={labelClasses}>Travel fee ($)</span>
            <input
              inputMode="numeric"
              value={travel}
              onChange={(e) => setTravel(e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="None"
              className={`${fieldClasses} text-right tabular-nums`}
            />
          </label>
          <label className="block">
            <span className={labelClasses}>Accommodation ($)</span>
            <input
              inputMode="numeric"
              value={accommodation}
              onChange={(e) => setAccommodation(e.target.value.replace(/[^0-9]/g, ""))}
              placeholder="None"
              className={`${fieldClasses} text-right tabular-nums`}
            />
          </label>
          <p className="text-xs text-gray-500 sm:col-span-2">
            Added to this estimate as separate lines. The couple sees them when they open it.
          </p>
        </div>
      )}
      {confirming && (
        <div role="alertdialog" className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            This wedding is {Math.round(area!.miles)} mi away. If the couple opens your estimate, {leadFeeText(leadFeeCents)} is charged.
          </p>
          <div className="flex gap-2">
            <button
              className={buttonClasses("primary", "sm")}
              onClick={() => {
                const c = confirming;
                setConfirming(null);
                resolve(c.body, c.label);
              }}
            >
              Send estimate
            </button>
            <button className={buttonClasses("outline", "sm")} onClick={() => setConfirming(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2 text-sm">
        {mode === "view" && (
          <>
            <button
              className={buttonClasses("primary", "sm")}
              onClick={() => send({ action: "approve" }, "Sent")}
            >
              {outOfArea && isQuote ? "Send estimate anyway" : "Approve & send"}
            </button>
            {outOfArea && canPass && (
              <button
                className={buttonClasses("outline", "sm")}
                onClick={() => resolve({ action: "pass" }, "Passed. No charge, and the couple isn't told.")}
              >
                Pass (free)
              </button>
            )}
            <button
              className={buttonClasses("outline", "sm")}
              onClick={() => setMode("edit")}
            >
              Edit
            </button>
            <button
              className={buttonClasses("outline", "sm")}
              onClick={() => {
                setText("");
                setMode("guide");
              }}
            >
              Guide the agent
            </button>
            <button
              className={buttonClasses("outline", "sm")}
              onClick={() =>
                resolve({ action: "take_over" }, "You're handling this thread")
              }
            >
              Take over
            </button>
            <button
              className="rounded-full px-3 py-1 text-red-600"
              onClick={() => resolve({ action: "reject" }, "Dismissed")}
            >
              Reject
            </button>
          </>
        )}
        {mode === "edit" && (
          <button
            className={buttonClasses("primary", "sm")}
            onClick={() =>
              send({ action: "edit", message: text }, "Sent your version")
            }
          >
            Send edited
          </button>
        )}
        {mode === "guide" && (
          <button
            className={buttonClasses("primary", "sm")}
            onClick={() =>
              resolve(
                { action: "guide", guidance: text },
                "Agent is rewriting with your guidance"
              )
            }
          >
            Send guidance
          </button>
        )}
        {mode !== "view" && (
          <button className="px-3 py-1" onClick={() => setMode("view")}>
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}
