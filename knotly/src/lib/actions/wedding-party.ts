// src/lib/actions/wedding-party.ts — the couple's Wedding Party (add, edit, remove members).
import { z } from "zod";
import { getProject } from "./wedding";
import { fail, ok, parseInput, type Sb } from "./result";
import { PARTY_LIMIT, PARTY_POSITIONS, PARTY_SIDES, sortMembers, type PartyMember } from "@/lib/wedding-party";

const NO_PROJECT = "Save your wedding on Our Wedding first.";

// Empty text means "clear it".
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((s) => s || null);

export const SavePartyMemberInput = z.object({
  id: z.uuid().optional(), // present = edit
  name: z.string().trim().min(1, "Add their name.").max(120),
  side: z.enum(PARTY_SIDES),
  position: z
    .enum(PARTY_POSITIONS)
    .or(z.literal(""))
    .nullish()
    .transform((p) => p || null),
  email: text(254).refine((v) => v === null || z.email().safeParse(v).success, "Check the email address."),
  phone: text(40),
  notes: text(1000),
});
export type SavePartyMemberInput = z.input<typeof SavePartyMemberInput>;

export const DeletePartyMemberInput = z.object({ id: z.uuid() });
export type DeletePartyMemberInput = z.input<typeof DeletePartyMemberInput>;

const COLUMNS = "id, name, side, position, email, phone, notes, sort";

/** The wedding party, honor positions first. RLS keeps it to their own wedding. */
export async function loadWeddingParty(sb: Sb, userId: string) {
  const project = await getProject(sb, userId);
  if (!project) return { project: null, members: [] as PartyMember[] };
  const { data } = await sb.from("wedding_party_members").select(COLUMNS).eq("project_id", project.id);
  return { project, members: sortMembers((data ?? []) as PartyMember[]) };
}

export async function savePartyMember(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SavePartyMemberInput, input);
  if (!p.ok) return p;
  const { id, ...fields } = p.data;
  const project = await getProject(sb, userId);
  if (!project) return fail(NO_PROJECT);

  if (id) {
    const { data, error } = await sb
      .from("wedding_party_members")
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("project_id", project.id)
      .select(COLUMNS);
    if (error) return fail(error.message);
    if (!data?.length) return fail("That member isn't in your wedding party.");
    return ok({ member: data[0] as PartyMember });
  }

  const { count } = await sb.from("wedding_party_members").select("id", { count: "exact", head: true }).eq("project_id", project.id);
  if ((count ?? 0) >= PARTY_LIMIT) return fail(`Your wedding party can have up to ${PARTY_LIMIT} members.`);
  const { data, error } = await sb
    .from("wedding_party_members")
    .insert({ ...fields, project_id: project.id, sort: count ?? 0 })
    .select(COLUMNS)
    .single();
  if (error) return fail(error.message);
  return ok({ member: data as PartyMember });
}

export async function deletePartyMember(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(DeletePartyMemberInput, input);
  if (!p.ok) return p;
  const project = await getProject(sb, userId);
  if (!project) return fail(NO_PROJECT);
  const { data, error } = await sb.from("wedding_party_members").delete().eq("id", p.data.id).eq("project_id", project.id).select("id");
  if (error) return fail(error.message);
  return data?.length ? ok({ removed: p.data.id }) : fail("That member isn't in your wedding party.");
}
