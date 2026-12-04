// src/components/dashboard/PartnerCard.tsx — top of Our Wedding: invite your partner, see who has
// access, remove (owner) or leave (partner). Spec: couple-partner-access-spec.md.
"use client";
import { useState } from "react";
import clsx from "clsx";
import { Button } from "@/components/ui/Button";
import { fieldClasses, panelClasses } from "@/components/ui/fields";
import { useAction } from "@/components/dashboard/useAction";
import { cancelPartnerInviteAction, invitePartnerAction, leaveWeddingAction, removePartnerAction } from "@/app/client/dashboard/actions";
import type { PendingInvite, WeddingMember } from "@/lib/actions/partner";

const label = (m: WeddingMember) => m.full_name?.trim() || m.email || "Your partner";

export default function PartnerCard(p: {
  isOwner: boolean;
  owner: WeddingMember | null;
  partner: WeddingMember | null;
  invite: PendingInvite | null;
  suggestedName: string;
  justJoined: boolean;
}) {
  const act = useAction();
  const [name, setName] = useState(p.suggestedName);
  const [email, setEmail] = useState("");

  if (p.partner) {
    const other = p.isOwner ? p.partner : p.owner;
    return (
      <section className={clsx(panelClasses, "mt-6 flex flex-wrap items-center justify-between gap-3 p-4 text-sm")}>
        <p>
          {p.justJoined && <strong className="mr-1 text-emerald-700">Welcome! </strong>}
          You&apos;re planning together with <strong>{other ? label(other) : "your partner"}</strong>
          {other?.email && other.full_name && <span className="text-gray-500"> ({other.email})</span>}. You both see and edit
          everything here.
        </p>
        {p.isOwner ? (
          <button
            type="button"
            className="text-xs text-gray-500 underline"
            disabled={act.pending}
            onClick={() =>
              confirm(`Remove ${label(p.partner!)}? They'll lose access to your wedding right away.`) &&
              act.run(() => removePartnerAction(), undefined, "Removed.")
            }
          >
            Remove partner
          </button>
        ) : (
          <button
            type="button"
            className="text-xs text-gray-500 underline"
            disabled={act.pending}
            onClick={() => confirm("Leave this wedding? You'll lose access until you're invited again.") && act.run(() => leaveWeddingAction())}
          >
            Leave this wedding
          </button>
        )}
        {act.error && <p role="alert" className="w-full text-xs text-red-600">{act.error}</p>}
      </section>
    );
  }

  if (!p.isOwner) return null; // a partner always has an owner; only owners invite

  if (p.invite) {
    return (
      <section className={clsx(panelClasses, "mt-6 flex flex-wrap items-center justify-between gap-3 p-4 text-sm")}>
        <p>
          Invite sent to <strong>{p.invite.name ? `${p.invite.name} (${p.invite.email})` : p.invite.email}</strong>. It works until{" "}
          {new Date(p.invite.expires_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.
        </p>
        <div className="flex gap-3 text-xs">
          <button
            type="button"
            className="text-cyan-700 underline"
            disabled={act.pending}
            onClick={() => act.run(() => invitePartnerAction({ name: p.invite!.name ?? "", email: p.invite!.email }), undefined, "Sent again.")}
          >
            Resend
          </button>
          <button type="button" className="text-gray-500 underline" disabled={act.pending} onClick={() => act.run(() => cancelPartnerInviteAction())}>
            Cancel invite
          </button>
        </div>
        {act.error && <p role="alert" className="w-full text-xs text-red-600">{act.error}</p>}
        {act.notice && <p role="status" className="w-full text-xs text-emerald-700">{act.notice}</p>}
      </section>
    );
  }

  return (
    <section className={clsx(panelClasses, "mt-6 p-4")}>
      <h2 className="text-sm font-semibold">Plan together</h2>
      <p className="mt-0.5 text-sm text-gray-600">Invite your partner. They get their own sign-in and see everything here: guests, budget, vendors and messages.</p>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          act.run(() => invitePartnerAction({ name, email }), () => setEmail(""), "Invite sent.");
        }}
      >
        <input aria-label="Partner's name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Their name" className={clsx(fieldClasses, "w-40")} />
        <input
          aria-label="Partner's email"
          type="email"
          required
          maxLength={200}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="their@email.com"
          className={clsx(fieldClasses, "min-w-0 flex-1")}
        />
        <Button type="submit" color="cyan" disabled={act.pending || !email.trim()}>
          Send invite
        </Button>
      </form>
      {act.error && <p role="alert" className="mt-2 text-xs text-red-600">{act.error}</p>}
      {act.notice && <p role="status" className="mt-2 text-xs text-emerald-700">{act.notice}</p>}
    </section>
  );
}
