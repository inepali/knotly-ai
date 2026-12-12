// src/lib/actions/couple-contact.ts — the wedding owner's phone and contact preferences
// (docs/specs/lead-contact-reveal-spec.md). A phone is required before any vendor is asked; the owner
// can opt out of texts and/or calls, and vendors see that once the couple opens their estimate.
// Only the owner's contact is ever shown to vendors, so only the owner edits it.
import { z } from "zod";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { toE164 } from "@/lib/public-chat";
import { fail, ok, parseInput, type Sb } from "./result";

export const PHONE_REQUIRED =
  "Add your phone number in Our Wedding → The basics before asking vendors. You can choose no texts or no calls.";
export const PARTNER_PHONE_REQUIRED =
  "Your partner who created this wedding needs to add their phone number in Our Wedding → The basics before vendors can be asked.";

export type WeddingContact = {
  isOwner: boolean;
  hasPhone: boolean;
  /** Only for the owner. */
  phone: string | null;
  noText: boolean;
  noCall: boolean;
  phoneVerified: boolean;
};

type Row = {
  is_owner: boolean;
  has_phone: boolean;
  phone: string | null;
  no_text: boolean;
  no_call: boolean;
  phone_verified: boolean | null;
};

/** The wedding's contact as the signed-in couple member sees it; null before they have a wedding. */
export async function loadWeddingContact(sb: Sb): Promise<WeddingContact | null> {
  const { data, error } = await sb.rpc("my_wedding_contact");
  if (error) {
    console.error("[couple-contact] load", error.message);
    return null;
  }
  const r = (Array.isArray(data) ? data[0] : data) as Row | null | undefined;
  if (!r) return null;
  return {
    isOwner: !!r.is_owner,
    hasPhone: !!r.has_phone,
    phone: r.phone ?? null,
    noText: !!r.no_text,
    noCall: !!r.no_call,
    phoneVerified: !!r.phone_verified,
  };
}

/**
 * Before asking vendors (post, more estimates, direct request): the owner's phone must be on file.
 * There is no way to skip it; texts and calls are the only things a couple can opt out of.
 */
export async function requireWeddingPhone(sb: Sb) {
  const c = await loadWeddingContact(sb);
  if (!c) return fail("Please set up your wedding first.");
  if (!c.hasPhone) return fail(c.isOwner ? PHONE_REQUIRED : PARTNER_PHONE_REQUIRED);
  return ok(c);
}

export const SaveContactInput = z.object({
  phone: z
    .string()
    .trim()
    .min(1, "Your phone number is required.")
    .max(25, "That phone number is too long.")
    .transform((p, ctx) => {
      const e164 = toE164(p);
      if (!e164) {
        ctx.addIssue({ code: "custom", message: "Please enter a valid phone number, like (704) 555-0100." });
        return z.NEVER;
      }
      return e164;
    }),
  noText: z.boolean().default(false),
  noCall: z.boolean().default(false),
});
export type SaveContactInput = z.input<typeof SaveContactInput>;

/** Save the owner's phone and preferences. The partner can't change the owner's contact. */
export async function saveWeddingContact(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SaveContactInput, input);
  if (!p.ok) return p;
  const current = await loadWeddingContact(sb);
  if (current && !current.isOwner) return fail("Only the person who created the wedding can change its contact number.");

  const { error } = await sb
    .from("profiles")
    .update({ phone: p.data.phone, contact_no_text: p.data.noText, contact_no_call: p.data.noCall })
    .eq("id", userId);
  if (error) return fail(error.message);

  // A number typed here isn't verified: if it replaced a phone verified at sign-up, say so.
  if (current?.phoneVerified && current.phone !== p.data.phone) {
    const { error: vErr } = await supabaseAdmin.from("profiles").update({ phone_verified: false }).eq("id", userId);
    if (vErr) console.error("[couple-contact] clear phone_verified", vErr.message);
  }
  return ok({ phone: p.data.phone, noText: p.data.noText, noCall: p.data.noCall });
}
