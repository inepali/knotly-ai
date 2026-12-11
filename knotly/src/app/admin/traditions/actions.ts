"use server";
// Admin → Tradition packs server actions (wedding-site-templates-admin-spec.md, step 5). Both admin
// levels can edit, send for review, record the review and publish. Each action re-checks the admin.
import { revalidatePath } from "next/cache";
import { adminOrError } from "@/lib/admin-session";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  createPack,
  moveItem,
  publishPack,
  saveItem,
  savePack,
  sendForReview,
  setItemArchived,
  setPackArchived,
  type SaveItemInput,
} from "@/lib/tradition-pack-admin";

type Result = { ok: true } | { ok: false; error: string };

function refresh(key?: string) {
  revalidatePath("/admin/traditions");
  if (key) revalidatePath(`/admin/traditions/${key}`);
}

async function run<T>(fn: (adminId: string) => Promise<{ ok: true; data: T } | { ok: false; error: string }>, key?: string): Promise<Result> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await fn(me.userId);
  if (!r.ok) return { ok: false, error: r.error };
  refresh(key);
  return { ok: true };
}

export async function createPackAction(input: { key: string; name: string; description: string }): Promise<{ ok: true; key: string } | { ok: false; error: string }> {
  const me = await adminOrError();
  if (me.error !== undefined) return { ok: false, error: me.error };
  const r = await createPack(supabaseAdmin, me.userId, input);
  if (!r.ok) return { ok: false, error: r.error };
  refresh();
  return { ok: true, key: r.data.key };
}

export const savePackAction = async (input: { key: string; name: string; description: string }) =>
  run((a) => savePack(supabaseAdmin, a, input), input.key);
export const saveItemAction = async (input: SaveItemInput) => run((a) => saveItem(supabaseAdmin, a, input), input.packKey);
export const moveItemAction = async (input: { packKey: string; id: string; by: 1 | -1 }) => run((a) => moveItem(supabaseAdmin, a, input), input.packKey);
export const setItemArchivedAction = async (input: { packKey: string; id: string; archived: boolean }) =>
  run((a) => setItemArchived(supabaseAdmin, a, input), input.packKey);
export const sendForReviewAction = async (key: string) => run((a) => sendForReview(supabaseAdmin, a, key), key);
export const publishPackAction = async (input: { key: string; reviewer: string; reviewedOn: string; note: string }) =>
  run((a) => publishPack(supabaseAdmin, a, input), input.key);
export const setPackArchivedAction = async (key: string, archived: boolean) =>
  run((a) => setPackArchived(supabaseAdmin, a, { key, archived }), key);
