// src/components/admin/dashboard/Assignee.tsx — who has this item: initials + name, "Take it" when
// nobody does, and "Assign to…" (admin-dashboard-spec.md §1a). Taking is atomic in the database:
// if someone got there first you see who.
"use client";
import { useState, useTransition } from "react";
import { assignAction, takeAction } from "@/app/admin/dashboard-actions";

export type TeamOption = { id: string; name: string; owner?: boolean };

export function initials(name: string) {
  return name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function AdminChip({ name, me }: { name: string; me?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-gray-700">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-violet-100 text-[11px] font-semibold text-violet-800" aria-hidden>
        {initials(name)}
      </span>
      {me ? "You" : name}
    </span>
  );
}

export default function Assignee({
  type,
  id,
  assigneeId,
  team,
  meId,
  ownersOnly = false,
}: {
  type: "meeting" | "identity_review" | "followup" | "approval";
  id: string;
  assigneeId: string | null;
  team: TeamOption[];
  meId: string;
  ownersOnly?: boolean;
}) {
  const [pending, start] = useTransition();
  const [current, setCurrent] = useState(assigneeId);
  const [msg, setMsg] = useState("");
  const options = ownersOnly ? team.filter((t) => t.owner) : team;
  const nameOf = (x: string | null) => team.find((t) => t.id === x)?.name ?? "Admin";

  const take = () =>
    start(async () => {
      setMsg("");
      const r = await takeAction(type, id);
      if (!r.ok) return setMsg(r.error);
      setCurrent(r.data?.adminId ?? meId);
      if (!r.data?.mine) setMsg(`${nameOf(r.data?.adminId ?? null)} already took this.`);
    });
  const assign = (to: string) =>
    start(async () => {
      setMsg("");
      if (!to) return;
      const target = to === "__unassign" ? null : to;
      const r = await assignAction(type, id, target);
      if (!r.ok) return setMsg(r.error);
      setCurrent(target);
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      {current ? (
        <AdminChip name={nameOf(current)} me={current === meId} />
      ) : (
        (!ownersOnly || team.find((t) => t.id === meId)?.owner) && (
          <button
            type="button"
            onClick={take}
            disabled={pending}
            className="rounded-lg bg-[#DFB33A] px-2.5 py-1 text-xs font-semibold text-gray-900 hover:bg-[#F0C13F] disabled:opacity-50"
          >
            Take it
          </button>
        )
      )}
      <label className="sr-only" htmlFor={`assign-${type}-${id}`}>
        Assign to
      </label>
      <select
        id={`assign-${type}-${id}`}
        value=""
        disabled={pending}
        onChange={(e) => assign(e.target.value)}
        className="rounded-md border border-gray-200 bg-white py-0.5 pr-6 pl-2 text-xs text-gray-600"
      >
        <option value="" disabled>
          Assign to…
        </option>
        {options.map((t) => (
          <option key={t.id} value={t.id}>
            {t.id === meId ? "Me" : t.name}
          </option>
        ))}
        {current && <option value="__unassign">— Unassign</option>}
      </select>
      {msg && (
        <span role="status" className="text-xs text-amber-700">
          {msg}
        </span>
      )}
    </div>
  );
}
