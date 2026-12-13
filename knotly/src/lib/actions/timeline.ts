// src/lib/actions/timeline.ts — Wedding-Day Timeline (add-on): items, the vendor contacts sheet,
// the starter template and the share link. Spec: wedding-day-timeline-spec.md.
import { z } from "zod";
import { shiftFrom, sortItems, templateItems, toMinutes, type TimelineContact, type TimelineItem } from "@/lib/timeline";
import { getProject } from "./wedding";
import { fail, ok, parseInput, type Sb } from "./result";

const LOCKED = "Unlock the Wedding-Day Timeline first.";
const NO_PROJECT = "Save your wedding details on Our Wedding first.";

const time = z
  .string()
  .trim()
  .refine((t) => toMinutes(t) != null, "Pick a time.");
const optTime = z
  .string()
  .trim()
  .nullish()
  .transform((v) => v || null)
  .refine((t) => t == null || toMinutes(t) != null, "Pick a time.");
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const SaveTimelineItemInput = z.object({
  id: z.uuid().optional(),
  starts_at: time,
  duration_min: z.number().int().min(1).max(720).nullish().transform((v) => v ?? null),
  title: z.string().trim().min(1, "Give it a title.").max(120),
  location: text(120),
  notes: text(1000),
  visibility: z.enum(["everyone", "party", "couple"]).default("everyone"),
  contact_ids: z.array(z.uuid()).max(40).default([]),
  /** When the start time changes, move every later item by the same amount. */
  shift_following: z.boolean().default(false),
});
export type SaveTimelineItemInput = z.input<typeof SaveTimelineItemInput>;

export const SaveTimelineContactInput = z.object({
  id: z.uuid().optional(),
  vendor_id: z.uuid().nullish().transform((v) => v ?? null),
  name: z.string().trim().min(1, "Add a name.").max(100),
  role: text(60),
  contact_name: text(80),
  phone: text(30),
  email: z
    .string()
    .trim()
    .max(120)
    .nullish()
    .transform((v) => v || null)
    .refine((v) => v == null || z.email().safeParse(v).success, "Check the email address."),
  arrival_time: optTime,
  notes: text(500),
});
export type SaveTimelineContactInput = z.input<typeof SaveTimelineContactInput>;

export const TimelineTemplateInput = z.object({ ceremony: time });
export type TimelineTemplateInput = z.input<typeof TimelineTemplateInput>;
export const TimelineIdInput = z.object({ id: z.uuid() });
export type TimelineIdInput = z.input<typeof TimelineIdInput>;

type VendorBits = { business_name: string; category: string | null; phone: string | null };
export type KnotlyCandidate = { vendor_id: string; name: string; category: string | null; phone: string | null };

async function ctx(sb: Sb, userId: string) {
  const project = await getProject(sb, userId);
  if (!project) return null;
  const { data: active } = await sb.rpc("has_addon", { p_project: project.id, p_key: "timeline" });
  return { project, projectId: project.id as string, active: !!active };
}

async function writable(sb: Sb, userId: string) {
  const c = await ctx(sb, userId);
  if (!c) return { error: NO_PROJECT } as const;
  if (!c.active) return { error: LOCKED } as const;
  return c;
}

const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

export async function loadTimeline(sb: Sb, userId: string) {
  const c = await ctx(sb, userId);
  if (!c) return fail(NO_PROJECT);
  const [{ data: events, error }, { data: contacts }, { data: threads }] = await Promise.all([
    sb
      .from("timeline_events")
      .select("id, starts_at, duration_min, title, location, notes, visibility, sort, timeline_event_contacts(contact_id)")
      .eq("project_id", c.projectId),
    sb
      .from("timeline_contacts")
      .select("id, vendor_id, name, role, contact_name, phone, email, arrival_time, notes, sort")
      .eq("project_id", c.projectId)
      .order("sort")
      .order("created_at"),
    sb.from("threads").select("vendor_id, vendors(business_name, category, phone)").eq("project_id", c.projectId),
  ]);
  if (error) return fail(error.message);

  const items: TimelineItem[] = sortItems(
    (events ?? []).map((e) => ({
      id: e.id as string,
      starts_at: String(e.starts_at).slice(0, 5),
      duration_min: (e.duration_min as number | null) ?? null,
      title: e.title as string,
      location: (e.location as string | null) ?? null,
      notes: (e.notes as string | null) ?? null,
      visibility: e.visibility as TimelineItem["visibility"],
      sort: (e.sort as number) ?? 0,
      contact_ids: ((e.timeline_event_contacts as { contact_id: string }[] | null) ?? []).map((x) => x.contact_id),
    }))
  );
  const sheet = ((contacts ?? []) as TimelineContact[]).map((x) => ({ ...x, arrival_time: x.arrival_time?.slice(0, 5) ?? null }));
  const added = new Set(sheet.map((x) => x.vendor_id).filter(Boolean));
  const seen = new Set<string>();
  const candidates: KnotlyCandidate[] = [];
  for (const t of threads ?? []) {
    const id = t.vendor_id as string | null;
    if (!id || added.has(id) || seen.has(id)) continue;
    seen.add(id);
    const v = one(t.vendors as unknown as VendorBits | VendorBits[] | null);
    candidates.push({ vendor_id: id, name: v?.business_name ?? "Vendor", category: v?.category ?? null, phone: v?.phone ?? null });
  }
  return ok({
    active: c.active,
    items,
    contacts: sheet,
    candidates,
    shareToken: c.project.timeline_share_token as string,
    partnerNames: (c.project.partner_names as string | null) ?? null,
    weddingDate: (c.project.wedding_date as string | null) ?? null,
    venue: (c.project.venue as string | null) ?? null,
  });
}

async function setLinks(sb: Sb, eventId: string, contactIds: string[]) {
  const del = await sb.from("timeline_event_contacts").delete().eq("event_id", eventId);
  if (del.error) return del.error.message;
  if (!contactIds.length) return null;
  const ins = await sb.from("timeline_event_contacts").insert([...new Set(contactIds)].map((contact_id) => ({ event_id: eventId, contact_id })));
  return ins.error ? "One of those vendors isn't on this timeline." : null;
}

export async function saveTimelineItem(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveTimelineItemInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const { id, contact_ids, shift_following, ...row } = p.data;

  if (!id) {
    const { data, error } = await sb.from("timeline_events").insert({ ...row, project_id: c.projectId }).select("id").single();
    if (error) return fail(error.message.includes("80 items") ? "A timeline can have up to 80 items." : error.message);
    const linkErr = await setLinks(sb, data.id as string, contact_ids);
    return linkErr ? fail(linkErr) : ok({ id: data.id as string, shifted: 0 });
  }

  const { data: before } = await sb.from("timeline_events").select("starts_at").eq("id", id).eq("project_id", c.projectId).maybeSingle();
  if (!before) return fail("That item is gone. Refresh the page.");
  const { error } = await sb.from("timeline_events").update(row).eq("id", id).eq("project_id", c.projectId);
  if (error) return fail(error.message);
  const linkErr = await setLinks(sb, id, contact_ids);
  if (linkErr) return fail(linkErr);

  let shifted = 0;
  const delta = (toMinutes(row.starts_at) ?? 0) - (toMinutes(String(before.starts_at)) ?? 0);
  if (shift_following && delta) {
    const { data: all } = await sb.from("timeline_events").select("id, starts_at").eq("project_id", c.projectId);
    const moves = shiftFrom(
      (all ?? []).map((e) => ({ id: e.id as string, starts_at: String(e.starts_at).slice(0, 5) })),
      String(before.starts_at).slice(0, 5),
      delta,
      id
    );
    const results = await Promise.all(
      moves.map((m) => sb.from("timeline_events").update({ starts_at: m.starts_at }).eq("id", m.id).eq("project_id", c.projectId))
    );
    shifted += results.filter((r) => !r.error).length;
  }
  return ok({ id, shifted });
}

export async function deleteTimelineItem(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(TimelineIdInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const { error } = await sb.from("timeline_events").delete().eq("id", p.data.id).eq("project_id", c.projectId);
  return error ? fail(error.message) : ok(true);
}

/** Fill an empty timeline with the starter day, built around the ceremony time. */
export async function applyTimelineTemplate(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(TimelineTemplateInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const { count } = await sb.from("timeline_events").select("id", { count: "exact", head: true }).eq("project_id", c.projectId);
  if (count) return fail("Your timeline already has items. Add to it instead.");
  const rows = templateItems(p.data.ceremony, (c.project.venue as string | null) ?? null).map((r) => ({ ...r, project_id: c.projectId }));
  const { error } = await sb.from("timeline_events").insert(rows);
  return error ? fail(error.message) : ok({ added: rows.length });
}

export async function saveTimelineContact(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveTimelineContactInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const { id, ...row } = p.data;
  const q = id
    ? sb.from("timeline_contacts").update(row).eq("id", id).eq("project_id", c.projectId).select("id").single()
    : sb.from("timeline_contacts").insert({ ...row, project_id: c.projectId }).select("id").single();
  const { data, error } = await q;
  if (error) {
    if (error.code === "23505") return fail("That vendor is already on your timeline.");
    if (error.message.includes("conversation with")) return fail("You can add Knotly vendors you've messaged.");
    if (error.message.includes("40 vendors")) return fail("Up to 40 vendors on a timeline.");
    return fail(error.message);
  }
  return ok({ id: data.id as string });
}

export async function deleteTimelineContact(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(TimelineIdInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const { error } = await sb.from("timeline_contacts").delete().eq("id", p.data.id).eq("project_id", c.projectId);
  return error ? fail(error.message) : ok(true);
}

/** New share link; the old one stops working. */
export async function resetTimelineLink(sb: Sb, userId: string) {
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const token = crypto.randomUUID();
  const { error } = await sb.from("couple_projects").update({ timeline_share_token: token }).eq("id", c.projectId);
  return error ? fail(error.message) : ok({ token });
}
