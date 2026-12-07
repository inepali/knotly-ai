// src/components/checklist/ChecklistBoard.tsx — the Tasks & Checklist page's interactive part.
// Every change goes through a server action (RLS-checked) and the page re-renders with fresh data.
"use client";
import Link from "next/link";
import type { Route } from "next";
import { useMemo, useState, useTransition } from "react";
import {
  addSubtaskAction,
  addTaskAction,
  removeTaskAction,
  setSubtaskAction,
  setTaskRemindersAction,
  updateTaskAction,
} from "@/app/client/dashboard/actions";
import { fieldClasses, panelClasses } from "@/components/ui/fields";
import { addDays, groupTasks, isOverdue, isSnoozed, progress, shortDate, taskLink, type ChecklistTask, type Member } from "@/lib/checklist";
import type { ChecklistData } from "@/lib/actions/checklist";

type Show = "todo" | "done" | "all";
type Who = "everyone" | "unassigned" | string; // or a member id

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

export default function ChecklistBoard({ data, today }: { data: ChecklistData; today: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [show, setShow] = useState<Show>("todo");
  const [who, setWho] = useState<Who>("everyone");
  const [showHidden, setShowHidden] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError("");
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Something went wrong.");
    });

  const { tasks, members, weddingDate, metro } = data;
  const visible = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.status === "hidden") return showHidden;
        if (show === "todo" && t.status !== "open") return false;
        if (show === "done" && t.status !== "done") return false;
        if (who === "unassigned") return !t.assigneeId;
        if (who !== "everyone") return t.assigneeId === who;
        return true;
      }),
    [tasks, show, who, showHidden]
  );
  const groups = groupTasks(visible, weddingDate);
  const stats = progress(tasks);
  const overdue = tasks.filter((t) => isOverdue(t, today) && !isSnoozed(t, today)).length;
  const soon = tasks.filter((t) => t.status === "open" && t.dueDate && t.dueDate >= today && t.dueDate <= addDays(today, 30)).length;
  const hiddenCount = tasks.filter((t) => t.status === "hidden").length;

  return (
    <div className="mt-6 space-y-6">
      <section className={`${panelClasses} p-5`}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-gray-600">Progress</p>
            <p className="text-2xl font-semibold">
              {stats.done} <span className="text-base font-normal text-gray-500">of {stats.total} done</span>
            </p>
          </div>
          <div className="flex gap-4 text-sm">
            <span className={overdue ? "font-semibold text-red-600" : "text-gray-500"}>{overdue} overdue</span>
            <span className="text-gray-600">{soon} due in the next 30 days</span>
          </div>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuenow={stats.percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-cyan-500" style={{ width: `${stats.percent}%` }} />
        </div>
        {!weddingDate && (
          <p className="mt-3 text-sm text-amber-800">
            Add your wedding date on <Link href="/client/dashboard/our-wedding" className="underline">Our Wedding</Link> to get due dates.
          </p>
        )}
        <label className="mt-4 flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" defaultChecked={data.reminders} onChange={(e) => run(() => setTaskRemindersAction(e.target.checked))} />
          Email me a weekly list of tasks coming up
        </label>
      </section>

      <AddTask members={members} onAdd={(i) => run(() => addTaskAction(i))} disabled={pending} />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {(
          [
            ["todo", "To do"],
            ["done", "Done"],
            ["all", "All"],
          ] as const
        ).map(([v, label]) => (
          <button key={v} type="button" onClick={() => setShow(v)} className={`rounded-full px-3 py-1 ${show === v ? "bg-cyan-500 text-white" : "bg-white text-gray-700 ring-1 ring-gray-200"}`}>
            {label}
          </button>
        ))}
        <select value={who} onChange={(e) => setWho(e.target.value)} className="rounded-full border-gray-200 py-1 text-sm" aria-label="Whose tasks">
          <option value="everyone">Everyone&apos;s tasks</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.isMe ? "Mine" : m.name}
            </option>
          ))}
          <option value="unassigned">Not assigned</option>
        </select>
        {hiddenCount > 0 && (
          <label className="ml-auto flex items-center gap-1 text-gray-600">
            <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> Show hidden ({hiddenCount})
          </label>
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {groups.length === 0 ? (
        <p className={`${panelClasses} p-6 text-sm text-gray-600`}>{show === "todo" ? "Nothing left to do here. Nice work." : "No tasks match."}</p>
      ) : (
        groups.map((g) => (
          <section key={g.key}>
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
              {g.label} <span className="font-normal normal-case">· {g.tasks.filter((t) => t.status === "done").length} of {g.tasks.length} done</span>
            </h2>
            <ul className={`${panelClasses} divide-y divide-gray-100`}>
              {g.tasks.map((t) => (
                <TaskRow
                  key={t.id}
                  task={t}
                  members={members}
                  metro={metro}
                  today={today}
                  open={open === t.id}
                  busy={pending}
                  onToggleOpen={() => setOpen(open === t.id ? null : t.id)}
                  run={run}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function AddTask({ members, onAdd, disabled }: { members: Member[]; onAdd: (i: { title: string; dueDate: string | null; assigneeId: string | null }) => void; disabled: boolean }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [assignee, setAssignee] = useState("");
  return (
    <form
      className={`${panelClasses} flex flex-wrap items-center gap-2 p-3`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onAdd({ title: title.trim(), dueDate: due || null, assigneeId: assignee || null });
        setTitle("");
        setDue("");
      }}
    >
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Add a task, e.g. Book a cake tasting" className={`${fieldClasses} min-w-0 flex-1`} aria-label="New task" />
      <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={`${fieldClasses} w-auto`} aria-label="Due date" />
      {members.length > 1 && (
        <select value={assignee} onChange={(e) => setAssignee(e.target.value)} className={`${fieldClasses} w-auto`} aria-label="Assign to">
          <option value="">Anyone</option>
          {members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.isMe ? "Me" : m.name}
            </option>
          ))}
        </select>
      )}
      <button disabled={disabled || !title.trim()} className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-600 disabled:opacity-50">
        Add
      </button>
    </form>
  );
}

function TaskRow({
  task: t,
  members,
  metro,
  today,
  open,
  busy,
  onToggleOpen,
  run,
}: {
  task: ChecklistTask;
  members: Member[];
  metro: string | null;
  today: string;
  open: boolean;
  busy: boolean;
  onToggleOpen: () => void;
  run: (fn: () => Promise<{ ok: boolean; error?: string }>) => void;
}) {
  const [step, setStep] = useState("");
  const link = taskLink(t, metro);
  const assignee = members.find((m) => m.id === t.assigneeId);
  const late = isOverdue(t, today);
  const snoozed = isSnoozed(t, today);
  const stepsDone = t.subtasks.filter((s) => s.done).length;
  const update = (patch: Omit<Parameters<typeof updateTaskAction>[0], "id">) => run(() => updateTaskAction({ id: t.id, ...patch }));

  return (
    <li className={`p-3 ${t.status === "hidden" ? "opacity-60" : ""}`}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 h-4 w-4"
          checked={t.status === "done"}
          disabled={busy || t.status === "hidden"}
          onChange={(e) => update({ status: e.target.checked ? "done" : "open" })}
          aria-label={`Mark "${t.title}" ${t.status === "done" ? "not done" : "done"}`}
        />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onToggleOpen} className={`text-left text-sm ${t.status === "done" ? "text-gray-400 line-through" : "text-gray-900"}`} aria-expanded={open}>
            {t.title}
          </button>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
            {t.dueDate && <span className={late && !snoozed ? "font-semibold text-red-600" : ""}>{late && !snoozed ? "Overdue · " : "Due "}{shortDate(t.dueDate)}</span>}
            {snoozed && t.snoozedUntil && <span>Snoozed until {shortDate(t.snoozedUntil)}</span>}
            {t.subtasks.length > 0 && <span>{stepsDone}/{t.subtasks.length} steps</span>}
            {t.notes && <span>Has notes</span>}
            {link && t.status === "open" && (
              <Link href={link.href as Route} className="font-medium text-cyan-700 hover:underline">
                {link.label} →
              </Link>
            )}
          </div>
        </div>
        {assignee && (
          <span title={assignee.isMe ? "You" : assignee.name} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-violet-100 text-xs font-semibold text-violet-800">
            {initials(assignee.name)}
          </span>
        )}
      </div>

      {open && (
        <div className="mt-3 space-y-3 pl-7">
          <textarea
            defaultValue={t.notes ?? ""}
            maxLength={2000}
            rows={2}
            placeholder="Notes"
            className={fieldClasses}
            onBlur={(e) => e.target.value !== (t.notes ?? "") && update({ notes: e.target.value })}
          />
          <ul className="space-y-1">
            {t.subtasks.map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={s.done} disabled={busy} onChange={(e) => run(() => setSubtaskAction(s.id, { done: e.target.checked }))} />
                <span className={s.done ? "text-gray-400 line-through" : ""}>{s.title}</span>
                <button type="button" onClick={() => run(() => setSubtaskAction(s.id, { remove: true }))} className="ml-auto text-xs text-gray-400 hover:text-red-600" aria-label={`Remove step ${s.title}`}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!step.trim()) return;
              run(() => addSubtaskAction(t.id, step.trim()));
              setStep("");
            }}
          >
            <input value={step} onChange={(e) => setStep(e.target.value)} maxLength={200} placeholder="Add a step" className={`${fieldClasses} flex-1`} />
            <button disabled={busy || !step.trim()} className="rounded-lg px-3 text-sm font-medium text-cyan-700 ring-1 ring-cyan-200 disabled:opacity-50">
              Add step
            </button>
          </form>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-1 text-gray-600">
              Due
              <input type="date" defaultValue={t.dueDate ?? ""} className="rounded-md border-gray-300 py-1 text-sm" onChange={(e) => update({ dueDate: e.target.value || null })} />
            </label>
            {members.length > 1 && (
              <select value={t.assigneeId ?? ""} onChange={(e) => update({ assigneeId: e.target.value || null })} className="rounded-md border-gray-300 py-1 text-sm" aria-label="Assign to">
                <option value="">Anyone</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.isMe ? "Me" : m.name}
                  </option>
                ))}
              </select>
            )}
            {t.status === "open" && (
              <button type="button" className="rounded-md px-2 py-1 text-gray-700 ring-1 ring-gray-200" onClick={() => update({ snoozedUntil: snoozed ? null : addDays(today, 7) })}>
                {snoozed ? "Unsnooze" : "Snooze a week"}
              </button>
            )}
            {t.status === "hidden" ? (
              <button type="button" className="rounded-md px-2 py-1 text-gray-700 ring-1 ring-gray-200" onClick={() => update({ status: "open" })}>
                Show again
              </button>
            ) : (
              <button type="button" className="ml-auto rounded-md px-2 py-1 text-red-600 hover:bg-red-50" onClick={() => run(() => removeTaskAction(t.id))}>
                {t.templateId === null ? "Delete" : "Hide"}
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
