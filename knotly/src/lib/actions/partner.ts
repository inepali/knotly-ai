// src/lib/actions/partner.ts — a couple's partner: invite, cancel, remove, leave, accept.
// Spec: couple-partner-access-spec.md. Membership itself lives in the database
// (couple_project_members); these wrap the partner_* functions.
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";

export const InvitePartnerInput = z.object({
  name: z.string().trim().max(80).optional().default(""),
  email: z.email("Enter your partner's email.").trim().max(200),
});
export type InvitePartnerInput = z.input<typeof InvitePartnerInput>;

/** 32 random bytes as URL-safe text (43 characters); only its hash is stored. */
export const newInviteToken = () => randomBytes(32).toString("base64url");
export const hashInviteToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const isInviteToken = (t: string) => /^[A-Za-z0-9_-]{43}$/.test(t);

export type WeddingMember = { user_id: string; role: "owner" | "partner"; full_name: string | null; email: string | null; joined_at: string };
export type PendingInvite = { name: string | null; email: string; created_at: string; expires_at: string };

/** Who's on this wedding, any pending invite, and what the signed-in person can do. */
export async function getPartnerState(sb: Sb, userId: string) {
  const [{ data: members, error }, { data: invite }] = await Promise.all([
    sb.rpc("wedding_members"),
    sb
      .from("couple_partner_invites")
      .select("name, email, created_at, expires_at")
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .maybeSingle(),
  ]);
  if (error) return fail(error.message);
  const list = (members ?? []) as WeddingMember[];
  const me = list.find((m) => m.user_id === userId);
  return ok({
    isOwner: me?.role === "owner",
    owner: list.find((m) => m.role === "owner") ?? null,
    partner: list.find((m) => m.role === "partner") ?? null,
    invite: (invite as PendingInvite | null) ?? null,
  });
}

/** Create the invite and email the link. The token is only ever in the email. */
export async function invitePartner(
  sb: Sb,
  input: unknown,
  deps: { send: (to: string, link: string, inviterName: string, names: string | null) => Promise<{ error?: string }>; baseUrl: string; inviterName: string; names: string | null }
) {
  const p = parseInput(InvitePartnerInput, input);
  if (!p.ok) return p;
  const token = newInviteToken();
  const { error } = await sb.rpc("partner_invite_create", { p_name: p.data.name, p_email: p.data.email, p_token_hash: hashInviteToken(token) });
  if (error) return fail(error.message); // the database words its refusals for people
  const sent = await deps.send(p.data.email.toLowerCase(), `${deps.baseUrl.replace(/\/$/, "")}/join-wedding/${token}`, deps.inviterName, deps.names);
  if (sent.error) return fail("The invite was saved, but the email didn't send. Try Resend.");
  return ok({ email: p.data.email.toLowerCase() });
}

export async function cancelPartnerInvite(sb: Sb) {
  const { error } = await sb.rpc("partner_invite_cancel");
  return error ? fail(error.message) : ok(true);
}

export async function removePartner(sb: Sb) {
  const { error } = await sb.rpc("partner_remove");
  return error ? fail(error.message) : ok(true);
}

export async function leaveWedding(sb: Sb) {
  const { error } = await sb.rpc("partner_leave");
  return error ? fail(error.message) : ok(true);
}

export const ACCEPT_ERRORS: Record<string, string> = {
  not_found: "This invite link isn't valid.",
  expired: "This invite has expired. Ask your partner to send a new one.",
  cancelled: "This invite was cancelled. Ask your partner to send a new one.",
  accepted: "This invite has already been used.",
  not_couple: "Invites are for couple accounts. Sign out and sign in with the invited email.",
  wrong_email: "This invite was sent to a different email. Sign in with the invited email.",
  partner_exists: "This wedding already has a partner.",
  has_wedding: "You're already planning a wedding on Knotly with this account. Contact support@knotly.net to combine them.",
};

/** Join as partner. `admin` is the service-role client (the accept function is server-only). */
export async function acceptPartnerInvite(admin: Sb, userId: string, token: string) {
  if (!isInviteToken(token)) return fail(ACCEPT_ERRORS.not_found);
  const { data, error } = await admin.rpc("partner_invite_accept", { p_token_hash: hashInviteToken(token), p_user: userId });
  if (error) return fail(error.message);
  return data === "ok" ? ok(true) : fail(ACCEPT_ERRORS[String(data)] ?? "Couldn't join this wedding.");
}

/** "j***@gmail.com" — enough to recognise, not enough to harvest. */
export function maskEmail(e: string) {
  const [u, d] = e.split("@");
  return d ? `${u.slice(0, 1)}***@${d}` : "***";
}
