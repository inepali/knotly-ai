// src/components/dashboard/WeddingPartyBoard.tsx — the Wedding Party page: counts, members grouped
// by side, and the add/edit dialog. Download PDF opens the print page; Share via Email opens the
// couple's own email app (nothing is sent by Knotly).
"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Button } from "@/components/ui/Button";
import { fieldClasses, labelClasses, panelClasses } from "@/components/ui/fields";
import { deletePartyMemberAction, savePartyMemberAction } from "@/app/client/dashboard/actions";
import {
  HONOR_POSITIONS,
  PARTY_LIMIT,
  PARTY_POSITIONS,
  PARTY_SIDES,
  partyMailto,
  partySideLabels,
  sortMembers,
  type PartyMember,
  type PartySide,
} from "@/lib/wedding-party";

type Draft = { id?: string; name: string; side: PartySide; position: string; email: string; phone: string; notes: string };
const EMPTY: Draft = { name: "", side: "a", position: "", email: "", phone: "", notes: "" };

const ICONS = {
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  heart: <path d="M19 14c1.5-1.5 3-3.3 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z" />,
  download: <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />,
  mail: (
    <>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </>
  ),
  plus: <path d="M5 12h14M12 5v14" />,
  pencil: <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />,
  trash: <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />,
};
function Icon({ name, className = "h-4 w-4" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={clsx("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

export default function WeddingPartyBoard({
  members: initial,
  partnerNames,
  hasWedding,
}: {
  members: PartyMember[];
  partnerNames: string | null;
  hasWedding: boolean;
}) {
  const [members, setMembers] = useState(initial);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const labels = useMemo(() => partySideLabels(partnerNames), [partnerNames]);
  const count = (side: PartySide) => members.filter((m) => m.side === side).length;

  function save(d: Draft) {
    setError("");
    start(async () => {
      const r = await savePartyMemberAction({
        id: d.id,
        name: d.name,
        side: d.side,
        position: d.position as never,
        email: d.email,
        phone: d.phone,
        notes: d.notes,
      });
      if (!r.ok || !r.member) {
        setError(r.ok ? "Something went wrong. Try again." : r.error);
        return;
      }
      const saved = r.member;
      setMembers((list) => sortMembers(d.id ? list.map((m) => (m.id === saved.id ? saved : m)) : [...list, saved]));
      setEditing(null);
      setMessage(d.id ? "Saved." : `${saved.name} added.`);
    });
  }

  function remove(id: string) {
    start(async () => {
      const r = await deletePartyMemberAction({ id });
      setConfirmDelete(null);
      if (!r.ok) setMessage(r.error);
      else setMembers((list) => list.filter((m) => m.id !== id));
    });
  }

  function share() {
    const href = partyMailto(members, labels, partnerNames);
    if (!href) {
      setMessage("Add members before sharing via email.");
      return;
    }
    setMessage("Opening your email app…");
    window.location.href = href;
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Wedding Party</h1>
          <p className="mt-1 text-sm text-gray-600">Manage your bridesmaids, groomsmen, and wedding party members</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button href="/client/print/wedding-party" target="_blank" variant="outline" color="gray">
            <Icon name="download" />
            Download PDF
          </Button>
          <Button type="button" variant="outline" color="gray" onClick={share}>
            <Icon name="mail" />
            Share via Email
          </Button>
          <Button
            type="button"
            disabled={!hasWedding || members.length >= PARTY_LIMIT}
            onClick={() => {
              setError("");
              setEditing({ ...EMPTY });
            }}
          >
            <Icon name="plus" />
            Add Member
          </Button>
        </div>
      </div>
      {!hasWedding && (
        <p className="mt-3 text-sm text-amber-700">
          Save your wedding on{" "}
          <Link href="/client/dashboard/our-wedding" className="font-medium underline">
            Our Wedding
          </Link>{" "}
          first, then add your wedding party.
        </p>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm text-gray-700">
          {message}
        </p>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <StatCard icon="users" label="Total Members" value={members.length} />
        <StatCard icon="heart" label={labels.a} value={count("a")} />
        <StatCard icon="users" label={labels.b} value={count("b")} />
      </div>

      {members.length === 0 ? (
        <div className={`${panelClasses} mt-8 p-8 text-center`}>
          <p className="text-sm text-gray-600">No one yet. Add your maid of honor, best man and the rest of your party.</p>
        </div>
      ) : (
        PARTY_SIDES.map((side) => {
          const group = members.filter((m) => m.side === side);
          if (!group.length) return null;
          return (
            <section key={side} className="mt-8">
              <h2 className="text-xl font-semibold tracking-tight">{side === "both" ? "Both Sides" : labels[side]}</h2>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {group.map((m) => (
                  <li key={m.id} className={`${panelClasses} p-5`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h3 className="truncate text-base font-semibold text-gray-900">{m.name}</h3>
                        {m.position && (
                          <span
                            className={clsx(
                              "rounded-md px-2 py-0.5 text-xs font-semibold",
                              HONOR_POSITIONS.has(m.position) ? "bg-[#5037C3] text-white" : "bg-gray-200 text-gray-700"
                            )}
                          >
                            {m.position}
                          </span>
                        )}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          aria-label={`Edit ${m.name}`}
                          className="rounded-md p-2.5 text-gray-600 hover:bg-gray-100"
                          onClick={() => {
                            setError("");
                            setEditing({
                              id: m.id,
                              name: m.name,
                              side: m.side,
                              position: m.position ?? "",
                              email: m.email ?? "",
                              phone: m.phone ?? "",
                              notes: m.notes ?? "",
                            });
                          }}
                        >
                          <Icon name="pencil" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${m.name}`}
                          className="rounded-md p-2.5 text-gray-600 hover:bg-gray-100"
                          onClick={() => setConfirmDelete(m.id)}
                        >
                          <Icon name="trash" />
                        </button>
                      </div>
                    </div>
                    {m.email && (
                      <a href={`mailto:${m.email}`} className="mt-2 block truncate text-sm text-gray-600 hover:underline">
                        {m.email}
                      </a>
                    )}
                    {m.phone && (
                      <a href={`tel:${m.phone.replace(/[^\d+]/g, "")}`} className="block text-sm text-gray-600 hover:underline">
                        {m.phone}
                      </a>
                    )}
                    {m.notes && <p className="mt-3 text-sm whitespace-pre-line text-gray-600">{m.notes}</p>}
                    {confirmDelete === m.id && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-2 text-sm">
                        <span className="text-red-800">Remove {m.name}?</span>
                        <button type="button" disabled={pending} className="font-semibold text-red-700 hover:underline" onClick={() => remove(m.id)}>
                          Remove
                        </button>
                        <button type="button" className="text-gray-600 hover:underline" onClick={() => setConfirmDelete(null)}>
                          Cancel
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      <MemberDialog
        draft={editing}
        labels={labels}
        error={error}
        pending={pending}
        onClose={() => setEditing(null)}
        onSave={save}
      />
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: keyof typeof ICONS; label: string; value: number }) {
  return (
    <div className={`${panelClasses} p-5`}>
      <p className="flex items-center gap-2 text-base font-semibold text-gray-900">
        <Icon name={icon} />
        {label}
      </p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-gray-900">{value}</p>
    </div>
  );
}

function MemberDialog({
  draft,
  labels,
  error,
  pending,
  onClose,
  onSave,
}: {
  draft: Draft | null;
  labels: Record<PartySide, string>;
  error: string;
  pending: boolean;
  onClose: () => void;
  onSave: (d: Draft) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [d, setD] = useState<Draft>(EMPTY);
  const editing = !!draft?.id;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (draft && !el.open) {
      setD(draft);
      el.showModal();
    } else if (!draft && el.open) el.close();
  }, [draft]);

  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setD((s) => ({ ...s, [k]: e.target.value }));

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="party-member-title"
      className="m-auto w-full max-w-md rounded-2xl p-0 shadow-xl backdrop:bg-gray-900/40"
    >
      <form
        className="space-y-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (d.name.trim()) onSave(d);
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="party-member-title" className="text-lg font-semibold">
              {editing ? "Edit Wedding Party Member" : "Add Wedding Party Member"}
            </h2>
            <p className="mt-1 text-sm text-gray-600">{editing ? "Update the member's information" : "Add a new member to your wedding party"}</p>
          </div>
          <button type="button" aria-label="Close" className="rounded-md p-2.5 text-gray-500 hover:bg-gray-100" onClick={onClose}>
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <label className="block">
          <span className={labelClasses}>Name *</span>
          <input className={fieldClasses} required maxLength={120} value={d.name} onChange={set("name")} />
        </label>
        <label className="block">
          <span className={labelClasses}>Side *</span>
          <select className={fieldClasses} value={d.side} onChange={set("side")}>
            {PARTY_SIDES.map((s) => (
              <option key={s} value={s}>
                {labels[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClasses}>Position</span>
          <select className={fieldClasses} value={d.position} onChange={set("position")}>
            <option value="">Select position</option>
            {PARTY_POSITIONS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClasses}>Email</span>
          <input type="email" className={fieldClasses} maxLength={254} value={d.email} onChange={set("email")} />
        </label>
        <label className="block">
          <span className={labelClasses}>Phone</span>
          <input type="tel" className={fieldClasses} maxLength={40} value={d.phone} onChange={set("phone")} />
        </label>
        <label className="block">
          <span className={labelClasses}>Notes</span>
          <textarea className={fieldClasses} rows={3} maxLength={1000} value={d.notes} onChange={set("notes")} />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <Button type="submit" className="w-full" disabled={pending || !d.name.trim()}>
          {pending ? "Saving…" : editing ? "Save Changes" : "Add Member"}
        </Button>
      </form>
    </dialog>
  );
}
