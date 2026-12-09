// src/components/admin/VendorAiOverrideForm.tsx — give one vendor different included AI replies.
"use client";
import { useState, useTransition } from "react";
import { saveVendorAiOverrideAction } from "@/app/admin/actions";
import { freeUntilFromDate } from "@/lib/actions/ai-pricing";
import { fieldClasses, labelClasses } from "@/components/ui/fields";

type Vendor = { id: string; name: string };
type Existing = { agent: number | null; chat: number | null; note: string; expires: string };

export default function VendorAiOverrideForm({ vendors, initial }: { vendors: Vendor[]; initial?: { vendorId: string } & Existing }) {
  const [vendorId, setVendorId] = useState(initial?.vendorId ?? vendors[0]?.id ?? "");
  const [agent, setAgent] = useState(initial?.agent?.toString() ?? "");
  const [chat, setChat] = useState(initial?.chat?.toString() ?? "");
  const [note, setNote] = useState(initial?.note ?? "");
  const [expires, setExpires] = useState(initial?.expires ?? "");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const count = (s: string) => (s.trim() === "" ? null : /^\d+$/.test(s.trim()) ? Number(s) : Number.NaN);

  const save = (remove: boolean) => {
    setMsg("");
    setError("");
    const until = freeUntilFromDate(expires);
    if (until === "invalid") return setError("Pick an end date, or leave it empty.");
    start(async () => {
      const r = await saveVendorAiOverrideAction({
        vendorId,
        includedAgentReplies: remove ? null : count(agent),
        includedChatReplies: remove ? null : count(chat),
        note,
        expiresAt: until,
      });
      if (!r.ok) setError(r.error);
      else setMsg(remove ? "Removed. This vendor uses the normal settings again." : "Saved.");
    });
  };

  return (
    <form
      className="grid gap-3 sm:grid-cols-5"
      onSubmit={(e) => {
        e.preventDefault();
        save(false);
      }}
    >
      <label className="block sm:col-span-2">
        <span className={labelClasses}>Vendor</span>
        <select className={fieldClasses} value={vendorId} onChange={(e) => setVendorId(e.target.value)} disabled={!!initial}>
          {vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={labelClasses}>Assistant replies</span>
        <input className={fieldClasses} inputMode="numeric" value={agent} onChange={(e) => setAgent(e.target.value)} placeholder="default" />
      </label>
      <label className="block">
        <span className={labelClasses}>Page-chat replies</span>
        <input className={fieldClasses} inputMode="numeric" value={chat} onChange={(e) => setChat(e.target.value)} placeholder="default" />
      </label>
      <label className="block">
        <span className={labelClasses}>Until (optional)</span>
        <input className={fieldClasses} type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </label>
      <label className="block sm:col-span-4">
        <span className={labelClasses}>Note</span>
        <input className={fieldClasses} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. pilot vendor" />
      </label>
      <div className="flex items-end gap-2">
        <button type="submit" disabled={pending || !vendorId} className="rounded-lg bg-cyan-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40">
          Save
        </button>
        {initial && (
          <button type="button" disabled={pending} onClick={() => save(true)} className="rounded-lg px-3 py-2 text-sm text-red-700 hover:bg-red-50">
            Remove
          </button>
        )}
      </div>
      {(msg || error) && (
        <p role={error ? "alert" : undefined} className={`text-sm sm:col-span-5 ${error ? "text-red-700" : "text-emerald-700"}`}>
          {error || msg}
        </p>
      )}
    </form>
  );
}
