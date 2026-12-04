// src/lib/couple-members.ts — everyone on a couple's wedding (owner + partner), for server code
// that emails "the couple" or checks that a user is one of them. Spec: couple-partner-access-spec.md.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type CoupleMember = { id: string; role: "owner" | "partner"; email: string | null; name: string | null };

export async function coupleMembers(projectId: string): Promise<CoupleMember[]> {
  const { data } = await supabaseAdmin
    .from("couple_project_members")
    .select("user_id, role, profiles(email, full_name)")
    .eq("project_id", projectId);
  return ((data ?? []) as unknown as { user_id: string; role: CoupleMember["role"]; profiles: { email: string | null; full_name: string | null } | null }[]).map((m) => ({
    id: m.user_id,
    role: m.role,
    email: m.profiles?.email ?? null,
    name: m.profiles?.full_name ?? null,
  }));
}

export async function isCoupleMember(projectId: string | null | undefined, userId: string): Promise<boolean> {
  if (!projectId) return false;
  const { data } = await supabaseAdmin
    .from("couple_project_members")
    .select("user_id")
    .eq("project_id", projectId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

/** Emails of everyone on the wedding, optionally leaving out the person who acted. */
export async function coupleEmails(projectId: string, except?: string): Promise<string[]> {
  return (await coupleMembers(projectId)).filter((m) => m.id !== except && m.email).map((m) => m.email!);
}
