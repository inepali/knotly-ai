// src/components/ui/MetroSelect.tsx — the "Metro Area" dropdown for couples and vendors
// (metro-areas-spec.md). Options show the label an admin gave each metro; the towns the chosen
// metro covers appear under it. A saved metro that has since been switched off stays selectable,
// marked, so the field never goes blank on its own.
"use client";
import { fieldClasses, labelClasses } from "@/components/ui/fields";

export type MetroChoice = { slug: string; name: string; state: string; label?: string; covers?: string[]; active?: boolean };

export const metroText = (m: MetroChoice) => m.label?.trim() || `${m.name}, ${m.state}`;

export default function MetroSelect({
  metros,
  value,
  onChange,
  helper,
  id,
}: {
  metros: MetroChoice[];
  value: string;
  onChange: (slug: string) => void;
  helper?: string;
  id?: string;
}) {
  const picked = metros.find((m) => m.slug === value);
  const covers = picked?.covers?.filter(Boolean) ?? [];
  return (
    <label className="block" htmlFor={id}>
      <span className={labelClasses}>Metro Area</span>
      <select id={id} className={fieldClasses} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose a metro area</option>
        {metros.map((m) => (
          <option key={m.slug} value={m.slug}>
            {metroText(m)}
            {m.active === false ? " (no longer offered)" : ""}
          </option>
        ))}
      </select>
      {covers.length > 0 && <p className="mt-1.5 text-xs text-gray-600">Covers {covers.join(", ")}</p>}
      {helper && <p className="mt-1 text-xs text-gray-500">{helper}</p>}
    </label>
  );
}
