"use client";
// src/components/vendor/ReferralFlyerDialog.tsx — "Generate a flyer" on Refer a Friend: pick a color,
// see the flyer, download the PDF (vendor-referral-flyer-spec.md §1). The preview uses the same copy,
// colors and QR encoder as the PDF route, so what they see is what prints.
import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { buttonClasses, fieldClasses, labelClasses } from "@/components/ui/fields";
import { FLYER_DEFAULT_COLOR, FLYER_INK, FLYER_INK_MUTED, FLYER_IVORY, FLYER_PRESETS, FLYER_QR_DARK, HEX_COLOR, flyerPalette } from "@/lib/flyer/colors";
import { FLYER_BENEFITS, FLYER_CTA, FLYER_EYEBROW, FLYER_HEADLINE, FLYER_ICONS, FLYER_SUBHEAD, flyerDisplayUrl, flyerFileName } from "@/lib/flyer/copy";
import { qrMatrix } from "@/lib/flyer/qr";

export type FlyerPreviewData = { url: string; code: string; referredLine: string; rewardLine: string; launchLine: string };

const STORAGE_KEY = "knotly:flyer-color";

export default function ReferralFlyerDialog({ data }: { data: FlyerPreviewData }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClasses("outline", "sm")}>
        <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <path d="M14 2v6h6M8 13h8M8 17h5" />
        </svg>
        Generate a flyer
      </button>
      <FlyerDialog open={open} onClose={() => setOpen(false)} data={data} />
    </>
  );
}

function FlyerDialog({ open, onClose, data }: { open: boolean; onClose: () => void; data: FlyerPreviewData }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [color, setColor] = useState(FLYER_DEFAULT_COLOR);
  const [hexText, setHexText] = useState(FLYER_DEFAULT_COLOR);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(STORAGE_KEY);
      } catch {
        /* storage blocked: start from the default */
      }
      const start = saved && HEX_COLOR.test(saved) ? saved.toUpperCase() : FLYER_DEFAULT_COLOR;
      setColor(start);
      setHexText(start);
      setError("");
      el.showModal();
    } else if (!open && el.open) el.close();
  }, [open]);

  const pick = (hex: string) => {
    const h = hex.toUpperCase();
    setColor(h);
    setHexText(h);
    setError("");
  };

  const download = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/referral-flyer?color=${encodeURIComponent(color)}`);
      if (!res.ok) {
        setError((await res.text()) || "Couldn't make the flyer. Please try again.");
        return;
      }
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = flyerFileName(data.code);
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
      try {
        localStorage.setItem(STORAGE_KEY, color);
      } catch {
        /* not remembered; fine */
      }
    } catch {
      setError("Couldn't make the flyer. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="flyer-dialog-title"
      className="m-auto w-full max-w-2xl rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40"
    >
      <div className="flex max-h-[90vh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-5">
          <div>
            <h2 id="flyer-dialog-title" className="text-lg font-semibold">
              Your referral flyer
            </h2>
            <p className="mt-1 text-sm text-gray-600">Hand it to vendors you meet at weddings. Two flyers print on one Letter sheet; cut along the dashed line.</p>
          </div>
          <button type="button" aria-label="Close" className="rounded-md p-2.5 text-gray-500 hover:bg-gray-100" onClick={onClose}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex flex-col gap-6 overflow-y-auto px-6 py-5 sm:flex-row">
          <div className="mx-auto shrink-0">{open && <FlyerPreview data={data} color={color} />}</div>
          <div className="min-w-0 flex-1 space-y-4">
            <fieldset>
              <legend className={labelClasses}>Primary color</legend>
              <p className="mb-2 text-xs text-gray-600">Match your brand. Text switches to dark or white so it always reads.</p>
              <div className="flex flex-wrap gap-2">
                {FLYER_PRESETS.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => pick(p.hex)}
                    aria-label={p.name}
                    aria-pressed={color === p.hex.toUpperCase()}
                    title={p.name}
                    className={clsx(
                      "size-11 rounded-full ring-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-700",
                      color === p.hex.toUpperCase() ? "ring-2 ring-gray-900" : "ring-1 ring-gray-900/10"
                    )}
                    style={{ background: p.hex }}
                  />
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="flyer-hex" className={labelClasses}>
                Custom color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Pick a custom color"
                  value={color.toLowerCase()}
                  onChange={(e) => pick(e.target.value)}
                  className="h-11 w-14 cursor-pointer rounded-lg border border-gray-300 bg-white p-1"
                />
                <input
                  id="flyer-hex"
                  value={hexText}
                  maxLength={7}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    const withHash = v.startsWith("#") ? v : `#${v}`;
                    setHexText(withHash.toUpperCase());
                    if (HEX_COLOR.test(withHash)) pick(withHash);
                  }}
                  placeholder="#007595"
                  className={clsx(fieldClasses, "max-w-32 font-mono uppercase")}
                />
              </div>
              {!HEX_COLOR.test(hexText) && <p className="mt-1 text-xs text-gray-600">Use 6 digits, like #007595.</p>}
            </div>
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-gray-100 px-6 py-4">
          <button type="button" className={buttonClasses("ghost", "md")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={download} className={buttonClasses("primary", "md")}>
            {busy ? "Making your PDF…" : "Download PDF"}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** The half-letter flyer at half size (264 × 408 px), drawn like the PDF. */
function FlyerPreview({ data, color }: { data: FlyerPreviewData; color: string }) {
  const pal = flyerPalette(color);
  const qr = useMemo(() => qrMatrix(data.url), [data.url]);
  const size = qr.length + 8;
  return (
    <div className="overflow-hidden rounded-lg shadow-md ring-1 ring-gray-900/10" style={{ width: 264, height: 408 }} aria-label="Flyer preview" role="img">
      <div
        style={{ width: 528, height: 816, transform: "scale(0.5)", transformOrigin: "top left", background: FLYER_IVORY, color: FLYER_INK }}
        className="flex flex-col font-sans"
        aria-hidden="true"
      >
        <div className="flex flex-col gap-[18px] px-8 pt-8">
          <div className="flex items-center justify-between gap-3">
            <span className="font-serif text-[26px] font-semibold" style={{ color: pal.accent }}>
              knotly
            </span>
            <span className="truncate rounded-full px-3 py-1.5 text-xs font-semibold" style={{ background: "#F5ECDD", color: "#7A5A22" }}>
              {data.launchLine}
            </span>
          </div>
          <div className="flex flex-col gap-2.5">
            <span className="text-xs font-semibold tracking-[0.12em] uppercase" style={{ color: pal.accent }}>
              {FLYER_EYEBROW}
            </span>
            <span className="font-serif text-[44px] leading-[48px] text-balance">{FLYER_HEADLINE}</span>
            <span className="text-sm" style={{ color: FLYER_INK_MUTED }}>
              {FLYER_SUBHEAD}
            </span>
          </div>
          <div className="flex flex-col gap-3">
            {FLYER_BENEFITS.map((b) => (
              <div key={b.title} className="flex gap-3 text-[13px] leading-[18px]" style={{ color: FLYER_INK_MUTED }}>
                <svg viewBox="0 0 24 24" width={22} height={22} className="mt-0.5 shrink-0" fill="none" stroke={pal.accent} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                  {FLYER_ICONS[b.icon].map((d) => (
                    <path key={d} d={d} />
                  ))}
                </svg>
                <span>
                  <b className="font-semibold" style={{ color: FLYER_INK }}>
                    {b.title}
                  </b>{" "}
                  {b.text}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="mx-6 mt-auto mb-6 flex items-center gap-[18px] rounded-[22px] p-[22px]" style={{ background: pal.panel, color: pal.panelText }}>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <span className="font-serif text-2xl">{FLYER_CTA}</span>
            <span className="text-[13px] leading-[18px]">{data.rewardLine}</span>
            <span className="truncate rounded-[10px] px-2.5 py-2 text-sm font-semibold" style={{ background: pal.linkBox }}>
              {flyerDisplayUrl(data.url)}
            </span>
            <span className="line-clamp-2 text-xs">{data.referredLine}</span>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-0.5 rounded-2xl bg-white p-2">
            <svg viewBox={`0 0 ${size} ${size}`} width={150} height={150} shapeRendering="crispEdges">
              {qr.map((row, r) =>
                row.map((on, c) => (on ? <rect key={`${r}-${c}`} x={c + 4} y={r + 4} width={1} height={1} fill={FLYER_QR_DARK} /> : null))
              )}
            </svg>
            <span className="pb-1 text-xs font-semibold tracking-[0.06em] uppercase" style={{ color: FLYER_INK }}>
              Code {data.code}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
