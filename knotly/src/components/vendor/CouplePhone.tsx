// src/components/vendor/CouplePhone.tsx — the couple's phone for a vendor, with only the routes the
// couple allows (docs/specs/lead-contact-reveal-spec.md): Call unless "no calls", Text unless "no texts".
import { phoneRoutes } from "@/lib/lead-board";
import { dialable, formatPhone } from "@/lib/phone";

export default function CouplePhone({ phone, noText, noCall }: { phone: string | null; noText: boolean; noCall: boolean }) {
  if (!phone) return <span className="text-gray-500">Not shared</span>;
  const r = phoneRoutes({ phone, noText, noCall });
  return (
    <span className="inline-flex flex-col gap-1">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium text-gray-900 tabular-nums">{formatPhone(phone)}</span>
        {r.call && (
          <a className="text-cyan-700 underline" href={`tel:${dialable(phone)}`}>
            Call
          </a>
        )}
        {r.text && (
          <a className="text-cyan-700 underline" href={`sms:${dialable(phone)}`}>
            Text
          </a>
        )}
      </span>
      {(noCall || noText) && (
        <span className="flex flex-wrap gap-1.5">
          {noCall && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-red-200">No calls</span>}
          {noText && <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800 ring-1 ring-red-200">No texts</span>}
        </span>
      )}
      {r.note && <span className="text-xs text-gray-600">{r.note}</span>}
    </span>
  );
}
