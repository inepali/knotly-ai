// src/lib/tradition-pack-admin.ts — Admin → Tradition packs (wedding-site-templates-admin-spec.md,
// step 5). A pack holds the events, "Our traditions" explainers and FAQs a couple can add to
// their wedding website. Admins edit the working copy; a reviewer from that tradition signs off,
// and only then does the content go live (tradition_packs.published_snapshot). Editing a live
// pack sends it back for review while the last approved content stays live.
// Called from admin server actions with the service-role client; every change is audit-logged.
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./actions/result";
import { VENDOR_CATEGORIES } from "./categories";

export const PACK_KEY = /^[a-z0-9](?:[a-z0-9_]{1,38}[a-z0-9])$/;
const ITEM_KEY = /^[a-z0-9](?:[a-z0-9_]{0,48}[a-z0-9])?$/;
const CATEGORY_SLUGS = VENDOR_CATEGORIES.map((c) => c.slug) as [string, ...string[]];

export type PackStatus = "draft" | "in_review" | "published" | "archived";
export type ItemKind = "event" | "explainer" | "faq";
export const ITEM_KINDS: ItemKind[] = ["event", "explainer", "faq"];

export type PackRow = {
  key: string;
  name: string;
  description: string;
  status: PackStatus;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  published_snapshot: unknown;
  published_at: string | null;
  updated_at: string;
};

export type PackItem = {
  id: string;
  pack_key: string;
  kind: ItemKind;
  item_key: string;
  title: string;
  body: string;
  dress_code: string | null;
  default_visibility: "everyone" | "invited";
  vendor_categories: string[];
  sort: number;
  archived: boolean;
};

const PACK_COLS = "key, name, description, status, reviewed_by_name, reviewed_at, review_note, published_snapshot, published_at, updated_at";
const ITEM_COLS = "id, pack_key, kind, item_key, title, body, dress_code, default_visibility, vendor_categories, sort, archived";

/** "Garba / Raas" → "garba_raas". */
export const slugKey = (s: string, max = 40) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // drop accents: "ā" → "a"
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, max)
    .replace(/_+$/, "");

async function audit(admin: Sb, adminId: string, action: string, key: string, before: unknown, after: unknown, reason: string | null = null) {
  const { error } = await admin.rpc("admin_log", {
    p_admin: adminId,
    p_action: action,
    p_target_type: "tradition_pack",
    p_target_id: key,
    p_reason: reason,
    p_before: before ?? null,
    p_after: after ?? null,
    p_approved_by: null,
  });
  if (error) console.error("[tradition-packs] admin_log", error.message);
}

export type PackListRow = {
  key: string;
  name: string;
  status: PackStatus;
  live: boolean;
  reviewer: string | null;
  reviewedAt: string | null;
  items: number;
  templates: number;
};

/** Every pack, with how many items it has and how many templates offer it. */
export async function listPacks(admin: Sb): Promise<PackListRow[]> {
  const [{ data: packs }, { data: items }, { data: templates }] = await Promise.all([
    admin.from("tradition_packs").select(PACK_COLS).order("name"),
    admin.from("tradition_pack_items").select("pack_key, archived"),
    admin.from("site_templates").select("traditions").neq("status", "archived"),
  ]);
  const count = new Map<string, number>();
  for (const i of (items ?? []) as { pack_key: string; archived: boolean }[]) if (!i.archived) count.set(i.pack_key, (count.get(i.pack_key) ?? 0) + 1);
  const offered = new Map<string, number>();
  for (const t of (templates ?? []) as { traditions: { packs?: unknown } | null }[]) {
    const keys = Array.isArray(t.traditions?.packs) ? (t.traditions!.packs as string[]) : [];
    for (const k of new Set(keys)) offered.set(k, (offered.get(k) ?? 0) + 1);
  }
  return ((packs ?? []) as PackRow[]).map((p) => ({
    key: p.key,
    name: p.name,
    status: p.status,
    live: p.published_snapshot !== null && p.status !== "archived",
    reviewer: p.reviewed_by_name,
    reviewedAt: p.reviewed_at,
    items: count.get(p.key) ?? 0,
    templates: offered.get(p.key) ?? 0,
  }));
}

/** Packs a template can offer: not archived, with whether each has live (reviewed) content. */
export async function packChoices(admin: Sb): Promise<{ key: string; name: string; status: PackStatus; live: boolean }[]> {
  const { data } = await admin.from("tradition_packs").select("key, name, status, published_snapshot").neq("status", "archived").order("name");
  return ((data ?? []) as (Pick<PackRow, "key" | "name" | "status"> & { published_snapshot: unknown })[]).map((p) => ({
    key: p.key,
    name: p.name,
    status: p.status,
    live: p.published_snapshot !== null,
  }));
}

export async function loadPack(admin: Sb, key: string): Promise<{ pack: PackRow; items: PackItem[] } | null> {
  if (!PACK_KEY.test(key)) return null;
  const [{ data: pack }, { data: items }] = await Promise.all([
    admin.from("tradition_packs").select(PACK_COLS).eq("key", key).maybeSingle(),
    admin.from("tradition_pack_items").select(ITEM_COLS).eq("pack_key", key).order("kind").order("sort").order("title"),
  ]);
  if (!pack) return null;
  return { pack: pack as PackRow, items: (items ?? []) as PackItem[] };
}

// ---------- packs ----------

export const CreatePackInput = z.object({
  key: z.string().trim().regex(PACK_KEY, "Key: 3–40 lowercase letters, numbers or underscores."),
  name: z.string().trim().min(1, "Give the pack a name.").max(60),
  description: z.string().trim().max(300).default(""),
});

export async function createPack(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(CreatePackInput, input);
  if (!p.ok) return p;
  const { error } = await admin.from("tradition_packs").insert({ ...p.data, status: "draft", updated_by: adminId });
  if (error) return fail(error.code === "23505" || /duplicate key/i.test(error.message) ? "That key is already used by another pack." : error.message);
  await audit(admin, adminId, "tradition_pack_create", p.data.key, null, p.data);
  return ok({ key: p.data.key });
}

export const SavePackInput = z.object({
  key: z.string().regex(PACK_KEY),
  name: z.string().trim().min(1, "Give the pack a name.").max(60),
  description: z.string().trim().max(300),
});

/** Rename or re-describe. A live pack goes back to review (the database does that). */
export async function savePack(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(SavePackInput, input);
  if (!p.ok) return p;
  const cur = await loadPack(admin, p.data.key);
  if (!cur) return fail("That pack doesn't exist any more.");
  if (cur.pack.status === "archived") return fail("Restore this pack from the archive before editing.");
  const { error } = await admin.from("tradition_packs").update({ name: p.data.name, description: p.data.description, updated_by: adminId }).eq("key", p.data.key);
  if (error) return fail(error.message);
  await audit(admin, adminId, "tradition_pack_update", p.data.key, { name: cur.pack.name, description: cur.pack.description }, { name: p.data.name, description: p.data.description });
  return ok({ key: p.data.key });
}

// ---------- items ----------

export const SaveItemInput = z
  .object({
    packKey: z.string().regex(PACK_KEY),
    /** Missing for a new item. */
    id: z.uuid().optional(),
    kind: z.enum(["event", "explainer", "faq"]),
    itemKey: z.string().trim().regex(ITEM_KEY, "Item key: lowercase letters, numbers or underscores.").optional(),
    title: z.string().trim().min(1, "Add a title.").max(120),
    body: z.string().trim().max(1000),
    dressCode: z.string().trim().max(200).optional(),
    defaultVisibility: z.enum(["everyone", "invited"]).default("everyone"),
    vendorCategories: z.array(z.enum(CATEGORY_SLUGS)).max(6).default([]),
  })
  .superRefine((i, ctx) => {
    if (i.kind === "faq" && !i.body) ctx.addIssue({ code: "custom", path: ["body"], message: "Add the answer." });
  });
export type SaveItemInput = z.input<typeof SaveItemInput>;

/** Add or edit one item. Its key is set once (from the title) and never changes, so couples
 *  who applied the pack aren't given the same item twice. */
export async function saveItem(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(SaveItemInput, input);
  if (!p.ok) return p;
  const i = p.data;
  const cur = await loadPack(admin, i.packKey);
  if (!cur) return fail("That pack doesn't exist any more.");
  if (cur.pack.status === "archived") return fail("Restore this pack from the archive before editing.");
  const isEvent = i.kind === "event";
  const cols = {
    title: i.title,
    body: i.body,
    dress_code: isEvent ? i.dressCode || null : null,
    default_visibility: isEvent ? i.defaultVisibility : "everyone",
    vendor_categories: isEvent ? [...new Set(i.vendorCategories)] : [],
  };

  if (i.id) {
    const before = cur.items.find((x) => x.id === i.id);
    if (!before) return fail("That item doesn't exist any more.");
    if (before.kind !== i.kind) return fail("An item can't change kind. Add a new one instead.");
    const { error } = await admin.from("tradition_pack_items").update({ ...cols, updated_at: new Date().toISOString() }).eq("id", i.id).eq("pack_key", i.packKey);
    if (error) return fail(error.message);
    await audit(admin, adminId, "tradition_item_update", i.packKey, { item: before.item_key, title: before.title }, { item: before.item_key, title: i.title });
    return ok({ id: i.id });
  }

  const taken = cur.items.map((x) => x.item_key);
  let key = i.itemKey || slugKey(i.title, 50) || i.kind;
  for (let n = 2; taken.includes(key); n++) key = `${(i.itemKey || slugKey(i.title, 46) || i.kind).slice(0, 46)}_${n}`;
  const sort = Math.max(0, ...cur.items.filter((x) => x.kind === i.kind).map((x) => x.sort + 10));
  const { data, error } = await admin
    .from("tradition_pack_items")
    .insert({ ...cols, pack_key: i.packKey, kind: i.kind, item_key: key, sort })
    .select("id")
    .single();
  if (error || !data) return fail(error?.message ?? "Couldn't add the item.");
  await audit(admin, adminId, "tradition_item_create", i.packKey, null, { item: key, kind: i.kind, title: i.title });
  return ok({ id: (data as { id: string }).id });
}

/** Move an item up or down among the items of its kind. */
export async function moveItem(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(z.object({ packKey: z.string().regex(PACK_KEY), id: z.uuid(), by: z.union([z.literal(-1), z.literal(1)]) }), input);
  if (!p.ok) return p;
  const cur = await loadPack(admin, p.data.packKey);
  if (!cur) return fail("That pack doesn't exist any more.");
  const item = cur.items.find((x) => x.id === p.data.id);
  if (!item) return fail("That item doesn't exist any more.");
  const list = cur.items.filter((x) => x.kind === item.kind);
  const at = list.findIndex((x) => x.id === item.id);
  const to = at + p.data.by;
  if (to < 0 || to >= list.length) return ok({ moved: false });
  const order = [...list];
  order.splice(at, 1);
  order.splice(to, 0, item);
  // Rewrite the sort numbers of this kind so the order is unambiguous.
  for (const [n, x] of order.entries()) {
    if (x.sort === n * 10) continue;
    const { error } = await admin.from("tradition_pack_items").update({ sort: n * 10 }).eq("id", x.id);
    if (error) return fail(error.message);
  }
  await audit(admin, adminId, "tradition_item_move", p.data.packKey, null, { item: item.item_key, by: p.data.by });
  return ok({ moved: true });
}

/** Archive (hide) or bring back an item. Items are never deleted, so their keys stay unique. */
export async function setItemArchived(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(z.object({ packKey: z.string().regex(PACK_KEY), id: z.uuid(), archived: z.boolean() }), input);
  if (!p.ok) return p;
  const cur = await loadPack(admin, p.data.packKey);
  const item = cur?.items.find((x) => x.id === p.data.id);
  if (!cur || !item) return fail("That item doesn't exist any more.");
  const { error } = await admin.from("tradition_pack_items").update({ archived: p.data.archived }).eq("id", item.id);
  if (error) return fail(error.message);
  await audit(admin, adminId, p.data.archived ? "tradition_item_archive" : "tradition_item_unarchive", p.data.packKey, null, { item: item.item_key });
  return ok({ id: item.id });
}

// ---------- review ----------

/** Draft → In review. A live pack is already back in review after any edit. */
export async function sendForReview(admin: Sb, adminId: string, key: string) {
  const cur = await loadPack(admin, key);
  if (!cur) return fail("That pack doesn't exist any more.");
  if (cur.pack.status !== "draft") return fail(cur.pack.status === "in_review" ? "It's already in review." : "Only a draft can be sent for review.");
  if (!cur.items.some((x) => !x.archived)) return fail("Add at least one item first.");
  const { error } = await admin.from("tradition_packs").update({ status: "in_review", updated_by: adminId }).eq("key", key).eq("status", "draft");
  if (error) return fail(error.message);
  await audit(admin, adminId, "tradition_pack_send_review", key, { status: "draft" }, { status: "in_review" });
  return ok({ key });
}

export const PublishPackInput = z.object({
  key: z.string().regex(PACK_KEY),
  reviewer: z.string().trim().min(2, "Add the reviewer's name.").max(80),
  reviewedOn: z.iso.date("Pick the review date."),
  note: z.string().trim().min(3, "Add a short note about the review.").max(1000),
});

/** In review → Published, with the reviewer's sign-off. The database snapshots the live content. */
export async function publishPack(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(PublishPackInput, input);
  if (!p.ok) return p;
  const { error } = await admin.rpc("publish_tradition_pack", {
    p_admin: adminId,
    p_key: p.data.key,
    p_reviewer: p.data.reviewer,
    p_reviewed_on: p.data.reviewedOn,
    p_note: p.data.note,
  });
  if (error) return fail(error.message);
  return ok({ key: p.data.key });
}

/** Archive hides a pack from templates; content couples already copied to their site stays. */
export async function setPackArchived(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(z.object({ key: z.string().regex(PACK_KEY), archived: z.boolean() }), input);
  if (!p.ok) return p;
  const cur = await loadPack(admin, p.data.key);
  if (!cur) return fail("That pack doesn't exist any more.");
  if (p.data.archived) {
    const { data: offering } = await admin.from("site_templates").select("name, traditions").neq("status", "archived");
    const names = ((offering ?? []) as { name: string; traditions: { packs?: unknown } | null }[])
      .filter((t) => Array.isArray(t.traditions?.packs) && (t.traditions!.packs as string[]).includes(p.data.key))
      .map((t) => t.name);
    if (names.length) return fail(`Templates still offer it: ${names.join(", ")}. Remove it from them first.`);
  }
  // Back from the archive: live again if it had reviewed content, otherwise a draft.
  const status: PackStatus = p.data.archived ? "archived" : cur.pack.published_snapshot ? "published" : "draft";
  if (status === cur.pack.status) return ok({ status });
  const { error } = await admin.from("tradition_packs").update({ status, updated_by: adminId }).eq("key", p.data.key);
  if (error) return fail(error.message);
  await audit(admin, adminId, p.data.archived ? "tradition_pack_archive" : "tradition_pack_unarchive", p.data.key, { status: cur.pack.status }, { status });
  return ok({ status });
}
