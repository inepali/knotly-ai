// src/components/ui/PlaceInput.tsx — a text box with Google Places suggestions (through
// /api/places/autocomplete). Picking a suggestion reports its place id; typing after a pick clears
// it, so the server only ever measures distance to a place the person actually chose.
// When Places isn't set up, it's just a text box.
"use client";
import { useEffect, useId, useRef, useState } from "react";
import { fieldClasses } from "@/components/ui/fields";

export type PickedPlace = { placeId: string | null; text: string; sessionToken: string | null };

type Suggestion = { placeId: string; main: string; secondary: string | null };

const newToken = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID().replace(/-/g, "")
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export default function PlaceInput({
  value,
  onChange,
  kind = "venue",
  placeholder,
  id,
  maxLength = 200,
}: {
  value: PickedPlace;
  onChange: (v: PickedPlace) => void;
  kind?: "venue" | "city";
  placeholder?: string;
  id?: string;
  maxLength?: number;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const [disabled, setDisabled] = useState(false);
  const token = useRef<string | null>(value.sessionToken);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  function search(q: string) {
    if (disabled || q.trim().length < 2) {
      setItems([]);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      token.current ??= newToken();
      const n = ++seq.current;
      try {
        const res = await fetch(
          `/api/places/autocomplete?q=${encodeURIComponent(q)}&kind=${kind}&session=${token.current}`
        );
        const j = (await res.json().catch(() => ({}))) as { suggestions?: Suggestion[]; disabled?: boolean };
        if (j.disabled) setDisabled(true);
        if (n === seq.current) {
          setItems(j.suggestions ?? []);
          setActive(-1);
          setOpen(true);
        }
      } catch {
        setItems([]);
      }
    }, 250);
  }

  function pick(s: Suggestion) {
    const text = s.secondary ? `${s.main}, ${s.secondary}` : s.main;
    onChange({ placeId: s.placeId, text: text.slice(0, maxLength), sessionToken: token.current });
    token.current = null; // the save's details lookup ends this session
    setOpen(false);
    setItems([]);
  }

  return (
    <div className="relative">
      <input
        id={id}
        className={fieldClasses}
        value={value.text}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open && items.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        onChange={(e) => {
          onChange({ placeId: null, text: e.target.value, sessionToken: token.current });
          search(e.target.value);
        }}
        onKeyDown={(e) => {
          if (!open || !items.length) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && active >= 0) {
            e.preventDefault();
            pick(items[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {value.placeId && <span className="pointer-events-none absolute top-2 right-3 text-xs text-emerald-600">✓</span>}
      {open && items.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 bg-white text-sm shadow-lg"
        >
          {items.map((s, i) => (
            <li
              key={s.placeId}
              role="option"
              aria-selected={i === active}
              className={`cursor-pointer px-3 py-2 ${i === active ? "bg-cyan-50" : "hover:bg-gray-50"}`}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
            >
              <span className="font-medium text-gray-900">{s.main}</span>
              {s.secondary && <span className="ml-1 text-gray-500">{s.secondary}</span>}
            </li>
          ))}
          <li className="px-3 py-1 text-right text-[10px] text-gray-400">Powered by Google</li>
        </ul>
      )}
    </div>
  );
}
