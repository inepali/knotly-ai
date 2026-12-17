// src/lib/actions/shot-list.ts — Photo Shot List (add-on): starter list, shots, people, cultural
// packs, sharing with Knotly photo/video vendors and the share link. Spec: photo-shot-list-spec.md.
import { z } from "zod";
import {
  CORE_GROUPS,
  PACK_KEYS,
  PACKS,
  packRows,
  partnerFirstNames,
  starterRows,
  suggestedPacks,
  type Shot,
} from "@/lib/shot-list";
import { getProject } from "./wedding";
import { fail, ok, parseInput, type Sb } from "./result";

const ADDON = "shot_list";
const LOCKED = "Unlock the Photo Shot List first.";
const NO_PROJECT = "Save your wedding details on Our Wedding first.";
const PHOTO_VIDEO = ["photographer", "videographer"];

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const groupKey = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/, "Pick a group.");

export const ShotPersonInput = z.object({
  name: z.string().trim().min(1).max(120),
  guest_id: z.uuid().nullish().transform((v) => v ?? null),
  party_member_id: z.uuid().nullish().transform((v) => v ?? null),
});

export const SaveShotInput = z.object({
  id: z.uuid().optional(),
  group_key: groupKey,
  description: z.string().trim().min(1, "Describe the shot.").max(200),
  priority: z.enum(["must", "important", "nice"]).default("important"),
  media: z.enum(["photo", "video", "both"]).default("both"),
  notes: text(500),
  people: z.array(ShotPersonInput).max(20, "Up to 20 people per shot.").default([]),
});
export type SaveShotInput = z.input<typeof SaveShotInput>;

export const ShotIdInput = z.object({ id: z.uuid() });
export type ShotIdInput = z.input<typeof ShotIdInput>;

export const HideShotInput = z.object({ id: z.uuid(), hidden: z.boolean() });
export type HideShotInput = z.input<typeof HideShotInput>;

export const MoveShotInput = z.object({ id: z.uuid(), direction: z.enum(["up", "down"]) });
export type MoveShotInput = z.input<typeof MoveShotInput>;

export const ShotSettingsInput = z.object({
  first_look: z.boolean().optional(),
  formals_point_person: text(120).optional(),
});
export type ShotSettingsInput = z.input<typeof ShotSettingsInput>;

export const ShotPackInput = z.object({ key: z.enum(PACK_KEYS as [string, ...string[]]), on: z.boolean() });
export type ShotPackInput = z.input<typeof ShotPackInput>;

export const ShotShareInput = z.object({ vendor_id: z.uuid(), on: z.boolean() });
export type ShotShareInput = z.input<typeof ShotShareInput>;

type Settings = { share_token: string; first_look: boolean; formals_point_person: string | null; packs: string[]; seeded_at: string | null };
type VendorBits = { business_name: string; category: string | null };
const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

async function ctx(sb: Sb, userId: string) {
  const project = await getProject(sb, userId);
  if (!project) return null;
  const { data: active } = await sb.rpc("has_addon", { p_project: project.id, p_key: ADDON });
  return { project, projectId: project.id as string, active: !!active, names: partnerFirstNames(project.partner_names as string | null) };
}

async function writable(sb: Sb, userId: string) {
  const c = await ctx(sb, userId);
  if (!c) return { error: NO_PROJECT } as const;
  if (!c.active) return { error: LOCKED } as const;
  return c;
}

async function readSettings(sb: Sb, projectId: string): Promise<Settings | null> {
  const { data } = await sb
    .from("shot_list_settings")
    .select("share_token, first_look, formals_point_person, packs, seeded_at")
    .eq("project_id", projectId)
    .maybeSingle();
  return (data as Settings | null) ?? null;
}

/** First open: create the settings row and the starter list (once per wedding). */
async function ensureSeeded(sb: Sb, projectId: string, names: [string, string]) {
  let s = await readSettings(sb, projectId);
  if (!s) {
    const { error } = await sb.from("shot_list_settings").insert({ project_id: projectId });
    if (error && error.code !== "23505") return error.message;
    s = await readSettings(sb, projectId);
  }
  if (!s || s.seeded_at) return null;
  const rows = starterRows(names).map((r) => ({ ...r, project_id: projectId }));
  const { error } = await sb.from("shot_list_items").upsert(rows, { onConflict: "project_id,template_key", ignoreDuplicates: true });
  if (error) return error.message;
  await sb.from("shot_list_settings").update({ seeded_at: new Date().toISOString() }).eq("project_id", projectId);
  return null;
}

export type ShotListData = Extract<Awaited<ReturnType<typeof loadShotList>>, { ok: true }>["data"];

export async function loadShotList(sb: Sb, userId: string) {
  const c = await ctx(sb, userId);
  if (!c) return fail(NO_PROJECT);
  if (c.active) {
    const err = await ensureSeeded(sb, c.projectId, c.names);
    if (err) return fail(err);
  }
  const [settings, items, party, guests, threads, shares, site] = await Promise.all([
    readSettings(sb, c.projectId),
    sb
      .from("shot_list_items")
      .select("id, group_key, pack_key, template_key, description, priority, media, notes, hidden, sort, shot_list_people(name, sort)")
      .eq("project_id", c.projectId)
      .order("sort")
      .order("created_at"),
    sb.from("wedding_party_members").select("id, name, position").eq("project_id", c.projectId).order("sort").order("created_at"),
    sb.from("guests").select("id, first_name, last_name, guest_households!inner(project_id)").eq("guest_households.project_id", c.projectId).limit(1000),
    sb.from("threads").select("vendor_id, vendors(business_name, category)").eq("project_id", c.projectId),
    sb.from("shot_list_shares").select("vendor_id").eq("project_id", c.projectId),
    sb.from("wedding_sites").select("traditions").eq("project_id", c.projectId).maybeSingle(),
  ]);
  if (items.error) return fail(items.error.message);

  const shots: (Shot & { template_key: string | null; hidden: boolean })[] = (items.data ?? []).map((r) => ({
    id: r.id as string,
    group_key: r.group_key as string,
    pack_key: (r.pack_key as string | null) ?? null,
    template_key: (r.template_key as string | null) ?? null,
    description: r.description as string,
    priority: r.priority as Shot["priority"],
    media: r.media as Shot["media"],
    notes: (r.notes as string | null) ?? null,
    hidden: !!r.hidden,
    sort: (r.sort as number) ?? 0,
    people: ((r.shot_list_people as { name: string; sort: number }[] | null) ?? []).sort((a, b) => a.sort - b.sort).map((p) => p.name),
  }));

  const shared = new Set((shares.data ?? []).map((s) => s.vendor_id as string));
  const seen = new Set<string>();
  const vendors: { vendor_id: string; name: string; category: string; shared: boolean }[] = [];
  for (const t of threads.data ?? []) {
    const id = t.vendor_id as string | null;
    const v = one(t.vendors as unknown as VendorBits | VendorBits[] | null);
    if (!id || seen.has(id) || !v?.category || !PHOTO_VIDEO.includes(v.category)) continue;
    seen.add(id);
    vendors.push({ vendor_id: id, name: v.business_name, category: v.category, shared: shared.has(id) });
  }

  return ok({
    active: c.active,
    shots,
    settings: {
      shareToken: settings?.share_token ?? null,
      firstLook: settings?.first_look ?? false,
      pointPerson: settings?.formals_point_person ?? null,
      packs: settings?.packs ?? [],
    },
    suggested: suggestedPacks(((site.data?.traditions as string[] | null) ?? [])).filter((k) => !(settings?.packs ?? []).includes(k)),
    people: [
      ...(party.data ?? []).map((m) => ({ kind: "party" as const, id: m.id as string, name: m.name as string, note: (m.position as string | null) ?? "Wedding party" })),
      ...(guests.data ?? []).map((gst) => ({
        kind: "guest" as const,
        id: gst.id as string,
        name: `${gst.first_name as string} ${(gst.last_name as string) ?? ""}`.trim(),
        note: "Guest",
      })),
    ],
    vendors,
    partnerNames: (c.project.partner_names as string | null) ?? null,
    weddingDate: (c.project.wedding_date as string | null) ?? null,
    venue: (c.project.venue as string | null) ?? null,
  });
}

/** Groups a shot may be saved in right now: core (First Look only when on) and packs turned on. */
async function allowedGroups(sb: Sb, projectId: string) {
  const s = await readSettings(sb, projectId);
  const packs = s?.packs ?? [];
  return new Set([
    ...CORE_GROUPS.filter((x) => x.key !== "first_look" || s?.first_look).map((x) => x.key),
    ...PACKS.filter((p) => packs.includes(p.key)).flatMap((p) => p.groups.map((x) => x.key)),
  ]);
}

async function setPeople(sb: Sb, itemId: string, people: z.output<typeof ShotPersonInput>[]) {
  const del = await sb.from("shot_list_people").delete().eq("item_id", itemId);
  if (del.error) return del.error.message;
  if (!people.length) return null;
  const ins = await sb.from("shot_list_people").insert(people.map((p, i) => ({ ...p, item_id: itemId, sort: i })));
  if (ins.error) return ins.error.message.includes("isn't") ? "One of those people isn't on this wedding anymore." : ins.error.message;
  return null;
}

export async function saveShot(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveShotInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const { id, people, ...row } = p.data;
  if (!(await allowedGroups(sb, c.projectId)).has(row.group_key)) return fail("Pick a group.");

  let shotId = id;
  if (!shotId) {
    const { data: last } = await sb
      .from("shot_list_items")
      .select("sort")
      .eq("project_id", c.projectId)
      .eq("group_key", row.group_key)
      .order("sort", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data, error } = await sb
      .from("shot_list_items")
      .insert({ ...row, project_id: c.projectId, sort: ((last?.sort as number | undefined) ?? 0) + 10 })
      .select("id")
      .single();
    if (error) return fail(error.message.includes("400 shots") ? "A shot list can have up to 400 shots." : error.message);
    shotId = data.id as string;
  } else {
    const { data, error } = await sb.from("shot_list_items").update(row).eq("id", shotId).eq("project_id", c.projectId).select("id");
    if (error) return fail(error.message);
    if (!data?.length) return fail("That shot is gone. Refresh the page.");
  }
  const err = await setPeople(sb, shotId, people);
  return err ? fail(err) : ok({ id: shotId });
}

/** The couple's own shots are deleted; starter and pack shots are hidden instead. */
export async function deleteShot(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(ShotIdInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const { data: row } = await sb.from("shot_list_items").select("template_key").eq("id", p.data.id).eq("project_id", c.projectId).maybeSingle();
  if (!row) return fail("That shot is gone. Refresh the page.");
  const { error } = row.template_key
    ? await sb.from("shot_list_items").update({ hidden: true }).eq("id", p.data.id).eq("project_id", c.projectId)
    : await sb.from("shot_list_items").delete().eq("id", p.data.id).eq("project_id", c.projectId);
  return error ? fail(error.message) : ok({ hidden: !!row.template_key });
}

export async function setShotHidden(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(HideShotInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const { error } = await sb.from("shot_list_items").update({ hidden: p.data.hidden }).eq("id", p.data.id).eq("project_id", c.projectId);
  return error ? fail(error.message) : ok(true);
}

/** Swap a shot with its neighbour in the same group. */
export async function moveShot(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(MoveShotInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const { data: me } = await sb.from("shot_list_items").select("id, group_key, sort").eq("id", p.data.id).eq("project_id", c.projectId).maybeSingle();
  if (!me) return fail("That shot is gone. Refresh the page.");
  const { data: rows } = await sb
    .from("shot_list_items")
    .select("id, sort")
    .eq("project_id", c.projectId)
    .eq("group_key", me.group_key)
    .eq("hidden", false)
    .order("sort")
    .order("created_at");
  const list = (rows ?? []).map((r, i) => ({ id: r.id as string, sort: i * 10 }));
  const at = list.findIndex((r) => r.id === me.id);
  const to = p.data.direction === "up" ? at - 1 : at + 1;
  if (at < 0 || to < 0 || to >= list.length) return ok(true);
  [list[at], list[to]] = [list[to], list[at]];
  const results = await Promise.all(
    list.map((r, i) => sb.from("shot_list_items").update({ sort: i * 10 }).eq("id", r.id).eq("project_id", c.projectId))
  );
  const bad = results.find((r) => r.error);
  return bad?.error ? fail(bad.error.message) : ok(true);
}

/** Show every hidden starter and pack shot again (for packs turned on). The couple's own shots are untouched. */
export async function resetShotStarter(sb: Sb, userId: string) {
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const s = await readSettings(sb, c.projectId);
  const packs = s?.packs ?? [];
  const missing = [...starterRows(c.names), ...packs.flatMap((k) => packRows(k, c.names))].map((r) => ({ ...r, project_id: c.projectId }));
  const add = await sb.from("shot_list_items").upsert(missing, { onConflict: "project_id,template_key", ignoreDuplicates: true });
  if (add.error) return fail(add.error.message);
  let q = sb.from("shot_list_items").update({ hidden: false }).eq("project_id", c.projectId).not("template_key", "is", null);
  q = packs.length ? q.or(`pack_key.is.null,pack_key.in.(${packs.join(",")})`) : q.is("pack_key", null);
  const { error } = await q;
  return error ? fail(error.message) : ok(true);
}

export async function saveShotSettings(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(ShotSettingsInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const patch = Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== undefined));
  if (!Object.keys(patch).length) return ok(true);
  const { error } = await sb.from("shot_list_settings").update(patch).eq("project_id", c.projectId);
  return error ? fail(error.message) : ok(true);
}

/** Turn a cultural pack on (adds its shots once; shows them again) or off (hides them, keeps edits). */
export async function setShotPack(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(ShotPackInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const s = await readSettings(sb, c.projectId);
  const packs = new Set(s?.packs ?? []);
  if (p.data.on) packs.add(p.data.key);
  else packs.delete(p.data.key);

  if (p.data.on) {
    const rows = packRows(p.data.key, c.names).map((r) => ({ ...r, project_id: c.projectId }));
    const add = await sb.from("shot_list_items").upsert(rows, { onConflict: "project_id,template_key", ignoreDuplicates: true });
    if (add.error) return fail(add.error.message.includes("400 shots") ? "A shot list can have up to 400 shots." : add.error.message);
  }
  const [vis, set] = await Promise.all([
    sb.from("shot_list_items").update({ hidden: !p.data.on }).eq("project_id", c.projectId).eq("pack_key", p.data.key),
    sb.from("shot_list_settings").update({ packs: [...packs] }).eq("project_id", c.projectId),
  ]);
  const err = vis.error ?? set.error;
  return err ? fail(err.message) : ok({ packs: [...packs] });
}

/** Share with (or stop sharing with) a Knotly photographer or videographer the couple talks to. */
export async function setShotShare(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(ShotShareInput, input);
  if (!p.ok) return p;
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  if (!p.data.on) {
    const { error } = await sb.from("shot_list_shares").delete().eq("project_id", c.projectId).eq("vendor_id", p.data.vendor_id);
    return error ? fail(error.message) : ok(true);
  }
  const { error } = await sb.from("shot_list_shares").insert({ project_id: c.projectId, vendor_id: p.data.vendor_id });
  if (!error || error.code === "23505") return ok(true);
  if (error.message.includes("conversation with")) return fail("You can share with Knotly vendors you've messaged.");
  if (error.message.includes("photographers and videographers")) return fail("Shot lists are shared with photographers and videographers.");
  return fail(error.message);
}

/** New share link; the old one stops working. */
export async function resetShotListLink(sb: Sb, userId: string) {
  const c = await writable(sb, userId);
  if ("error" in c) return fail(c.error!);
  const token = crypto.randomUUID();
  const { error } = await sb.from("shot_list_settings").update({ share_token: token }).eq("project_id", c.projectId);
  return error ? fail(error.message) : ok({ token });
}
