// src/lib/actions/checklist.ts — Tasks & Checklist (CO-2, tasks-checklist-spec.md), shared by the
// dashboard's server actions. Runs with the couple's own session: RLS (owns_project) limits every
// read and write to their wedding, and a trigger checks the assignee is on the wedding.
import { z } from "zod";
import { guestName, parseAssignee, type ChecklistTask, type Helper, type Member } from "@/lib/checklist";
import { getProject } from "./wedding";
import { fail, ok, parseInput, type Sb } from "./result";

const Id = z.uuid();
const Day = z.iso.date();
const Title = z.string().trim().min(1, "Give the task a name.").max(200);
/** "m:<member id>" or "g:<guest id>"; the database checks they belong to this wedding. */
const Assignee = z.string().regex(/^[mg]:[0-9a-f-]{36}$/i, "Choose who it's for.");

type Row = {
  id: string;
  title: string;
  due_date: string | null;
  status: ChecklistTask["status"];
  category: string | null;
  template_id: number | null;
  notes: string | null;
  assignee_id: string | null;
  assignee_guest_id: string | null;
  snoozed_until: string | null;
  months_before: number | string | null;
  checklist_templates: { href: string | null } | null;
  checklist_subtasks: { id: string; title: string; done: boolean; sort: number }[];
};

export async function loadChecklist(sb: Sb, userId: string) {
  const wedding = await getProject(sb, userId);
  if (!wedding) return null;
  const [{ data: rows, error }, { data: members }, { data: mine }, { data: guests }] = await Promise.all([
    sb
      .from("checklist_items")
      .select("id, title, due_date, status, category, template_id, notes, assignee_id, assignee_guest_id, snoozed_until, months_before, checklist_templates(href), checklist_subtasks(id, title, done, sort)")
      .eq("project_id", wedding.id),
    sb.rpc("wedding_members"),
    sb.from("couple_project_members").select("task_reminders").eq("project_id", wedding.id).eq("user_id", userId).maybeSingle(),
    sb
      .from("guests")
      .select("id, first_name, last_name, is_child, guest_households!inner(project_id, label)")
      .eq("guest_households.project_id", wedding.id)
      .order("first_name"),
  ]);
  if (error) console.error("[checklist] load", error.message);
  const tasks: ChecklistTask[] = ((rows ?? []) as unknown as Row[]).map((r) => ({
    id: r.id,
    title: r.title,
    dueDate: r.due_date,
    status: r.status,
    category: r.category,
    templateId: r.template_id,
    templateHref: r.checklist_templates?.href ?? null,
    notes: r.notes,
    assigneeId: r.assignee_id,
    assigneeGuestId: r.assignee_guest_id,
    snoozedUntil: r.snoozed_until,
    monthsBefore: r.months_before === null ? null : Number(r.months_before),
    subtasks: [...(r.checklist_subtasks ?? [])].sort((a, b) => a.sort - b.sort).map(({ id, title, done }) => ({ id, title, done })),
  }));
  const people: Member[] = ((members ?? []) as { user_id: string; full_name: string | null; email: string | null; role: string }[]).map((m) => ({
    id: m.user_id,
    name: m.full_name?.trim() || m.email?.split("@")[0] || (m.role === "owner" ? "Owner" : "Partner"),
    isMe: m.user_id === userId,
  }));
  const helpers: Helper[] = (
    (guests ?? []) as unknown as { id: string; first_name: string; last_name: string; is_child: boolean; guest_households: { label: string } | null }[]
  ).map((g) => ({ id: g.id, name: guestName(g.first_name, g.last_name), household: g.guest_households?.label ?? "", isChild: g.is_child }));
  return {
    helpers,
    weddingDate: (wedding.wedding_date as string | null) ?? null,
    metro: (wedding.metro_slug as string | null) ?? null,
    tasks,
    members: people,
    reminders: (mine as { task_reminders?: boolean } | null)?.task_reminders ?? true,
  };
}
export type ChecklistData = NonNullable<Awaited<ReturnType<typeof loadChecklist>>>;

export const AddTaskInput = z.object({ title: Title, dueDate: Day.nullish(), assignee: Assignee.nullish() });
export type AddTaskInput = z.input<typeof AddTaskInput>;

export async function addTask(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(AddTaskInput, input);
  if (!p.ok) return p;
  const wedding = await getProject(sb, userId);
  if (!wedding) return fail("Save your wedding details first.");
  const { error } = await sb.from("checklist_items").insert({
    project_id: wedding.id,
    title: p.data.title,
    due_date: p.data.dueDate ?? null,
    ...assigneeColumns(p.data.assignee ?? null),
  });
  return error ? fail(friendly(error.message)) : ok({});
}

export const UpdateTaskInput = z.object({
  id: Id,
  title: Title.optional(),
  dueDate: Day.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  assignee: Assignee.nullable().optional(),
  status: z.enum(["open", "done", "hidden"]).optional(),
  snoozedUntil: Day.nullable().optional(),
});
export type UpdateTaskInput = z.input<typeof UpdateTaskInput>;

export async function updateTask(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(UpdateTaskInput, input);
  if (!p.ok) return p;
  const { id, title, dueDate, notes, assignee, status, snoozedUntil } = p.data;
  const patch = Object.fromEntries(
    Object.entries({
      title,
      due_date: dueDate,
      notes: notes === undefined ? undefined : notes?.trim() || null,
      status,
      snoozed_until: snoozedUntil,
    }).filter(([, v]) => v !== undefined)
  );
  // Setting one kind of assignee clears the other (a task has one person).
  if (assignee !== undefined) Object.assign(patch, assigneeColumns(assignee));
  if (!Object.keys(patch).length) return ok({});
  const { data, error } = await sb.from("checklist_items").update(patch).eq("id", id).select("id");
  if (error) return fail(friendly(error.message));
  return data?.length ? ok({}) : fail("We couldn't find that task.");
}

/** The couple's own tasks are deleted; starter tasks are hidden (they can be shown again). */
export async function removeTask(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(z.object({ id: Id }), input);
  if (!p.ok) return p;
  const { data: row } = await sb.from("checklist_items").select("template_id").eq("id", p.data.id).maybeSingle();
  if (!row) return fail("We couldn't find that task.");
  const { error } =
    row.template_id === null
      ? await sb.from("checklist_items").delete().eq("id", p.data.id)
      : await sb.from("checklist_items").update({ status: "hidden" }).eq("id", p.data.id);
  return error ? fail(error.message) : ok({});
}

export const SubtaskInput = z.object({ itemId: Id, title: Title });
export async function addSubtask(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(SubtaskInput, input);
  if (!p.ok) return p;
  const { count } = await sb.from("checklist_subtasks").select("id", { count: "exact", head: true }).eq("item_id", p.data.itemId);
  if ((count ?? 0) >= 30) return fail("That's the most steps one task can have.");
  const { error } = await sb.from("checklist_subtasks").insert({ item_id: p.data.itemId, title: p.data.title, sort: count ?? 0 });
  return error ? fail(error.message) : ok({});
}

export async function setSubtask(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(z.object({ id: Id, done: z.boolean().optional(), remove: z.boolean().optional() }), input);
  if (!p.ok) return p;
  const { error } = p.data.remove
    ? await sb.from("checklist_subtasks").delete().eq("id", p.data.id)
    : await sb.from("checklist_subtasks").update({ done: !!p.data.done }).eq("id", p.data.id);
  return error ? fail(error.message) : ok({});
}

export async function setTaskReminders(sb: Sb, _userId: string, input: unknown) {
  const p = parseInput(z.object({ on: z.boolean() }), input);
  if (!p.ok) return p;
  const { error } = await sb.rpc("set_task_reminders", { p_on: p.data.on });
  return error ? fail(error.message) : ok({});
}

function assigneeColumns(key: string | null) {
  const { assigneeId, assigneeGuestId } = parseAssignee(key);
  return { assignee_id: assigneeId, assignee_guest_id: assigneeGuestId };
}

const friendly = (m: string) =>
  /guest list/.test(m) ? "Choose someone from your Guest List." : /Assign the task/.test(m) ? "Assign the task to someone on your wedding." : m;
