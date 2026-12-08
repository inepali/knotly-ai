// src/components/admin/dashboard/MeetingActions.tsx — on one owner call: enter the time from Google
// Calendar (and the Meet link, and the host), Mark call done (the existing verification action, so
// both records update), No-show (emails a re-book link from Knotly) or Cancel.
"use client";
import { useState } from "react";
import { useAction } from "@/components/dashboard/useAction";
import { closeMeetingAction, scheduleMeetingAction } from "@/app/admin/dashboard-actions";
import { markCallDoneAction } from "@/app/admin/actions";
import { fieldClasses } from "@/components/ui/fields";
import type { TeamOption } from "./Assignee";

type Mode = "" | "schedule" | "done" | "no_show" | "cancelled";

export default function MeetingActions({
  meetingId,
  vendorId,
  status,
  scheduledLocal,
  meetUrl,
  hostId,
  team,
  meId,
  outsideLaunchArea,
}: {
  meetingId: string;
  vendorId: string;
  status: string;
  scheduledLocal: string; // datetime-local in ET, or ""
  meetUrl: string | null;
  hostId: string | null;
  team: TeamOption[];
  meId: string;
  outsideLaunchArea: boolean;
}) {
  const act = useAction();
  const [mode, setMode] = useState<Mode>("");
  const [at, setAt] = useState(scheduledLocal);
  const [duration, setDuration] = useState("15");
  const [url, setUrl] = useState(meetUrl ?? "");
  const [host, setHost] = useState(hostId ?? meId);
  const [spokeWith, setSpokeWith] = useState("");
  const [notes, setNotes] = useState("");
  const [areaChecked, setAreaChecked] = useState(false);

  if (status !== "requested" && status !== "scheduled") return null;
  const btn = "rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => setMode(mode === "schedule" ? "" : "schedule")}>
          {status === "requested" ? "Enter time" : "Change time"}
        </button>
        <button type="button" className={btn} onClick={() => setMode(mode === "done" ? "" : "done")}>
          Mark call done
        </button>
        <button type="button" className={btn} onClick={() => setMode(mode === "no_show" ? "" : "no_show")}>
          No-show
        </button>
        <button type="button" className={btn} onClick={() => setMode(mode === "cancelled" ? "" : "cancelled")}>
          Cancel
        </button>
      </div>

      {mode === "schedule" && (
        <form
          className="grid gap-2 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(
              () => scheduleMeetingAction({ meetingId, at, duration, meetUrl: url, hostId: host || null }),
              () => setMode(""),
              "Saved."
            );
          }}
        >
          <label className="text-xs text-gray-600">
            Time (Eastern)
            <input required type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={fieldClasses} />
          </label>
          <label className="text-xs text-gray-600">
            Minutes
            <input type="number" min={5} max={180} value={duration} onChange={(e) => setDuration(e.target.value)} className={fieldClasses} />
          </label>
          <label className="text-xs text-gray-600">
            Google Meet link
            <input
              type="url"
              placeholder="https://meet.google.com/abc-defg-hij"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className={fieldClasses}
            />
          </label>
          <label className="text-xs text-gray-600">
            Host
            <select value={host} onChange={(e) => setHost(e.target.value)} className={fieldClasses}>
              {team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.id === meId ? "Me" : t.name}
                </option>
              ))}
            </select>
          </label>
          <div className="sm:col-span-2">
            <button disabled={act.pending} className="rounded-lg bg-gray-800 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
              Save
            </button>
          </div>
        </form>
      )}

      {mode === "done" && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(() => markCallDoneAction({ vendorId, spokeWith, notes }), () => setMode(""), "Call marked done.");
          }}
        >
          <input required placeholder="Who did you speak with?" value={spokeWith} onChange={(e) => setSpokeWith(e.target.value)} className={fieldClasses} />
          <textarea placeholder="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={fieldClasses} />
          {outsideLaunchArea && (
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" required checked={areaChecked} onChange={(e) => setAreaChecked(e.target.checked)} />
              Confirmed recent work in NC/SC (venues, dates)
            </label>
          )}
          <button disabled={act.pending} className="rounded-lg bg-gray-800 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
            Mark done
          </button>
        </form>
      )}

      {(mode === "no_show" || mode === "cancelled") && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.run(
              () => closeMeetingAction({ meetingId, status: mode, notes }),
              () => setMode(""),
              (r) =>
                mode === "no_show"
                  ? `Marked no-show; the vendor got a re-book email.${(r.ok ? (r.data?.noShows ?? 0) : 0) >= 2 ? " That's their 2nd no-show." : ""}`
                  : "Cancelled. The vendor can book again."
            );
          }}
        >
          <textarea placeholder="Note (optional)" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={fieldClasses} />
          <button disabled={act.pending} className="rounded-lg bg-gray-800 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-40">
            {mode === "no_show" ? "Mark no-show" : "Cancel call"}
          </button>
        </form>
      )}

      {act.error && <p role="alert" className="text-sm text-red-700">{act.error}</p>}
      {act.notice && <p className="text-sm text-emerald-700">✓ {act.notice}</p>}
    </div>
  );
}
