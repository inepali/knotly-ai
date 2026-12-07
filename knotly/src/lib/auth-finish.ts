// src/lib/auth-finish.ts — the last step of creating an account, shared by the email/phone code
// (/api/auth/verify) and Google (/auth/callback, /signup/finish). google-sso-spec.md §6.
import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { TERMS_VERSION, type SignupRole } from "@/lib/auth";
import { grantSignupCredit } from "@/lib/signup-credit";
import { claimChatsFromCookies } from "@/lib/public-chat-session";
import { captureReferralFromCookie } from "@/lib/referral-cookie";

export type FinishMethod = "email" | "phone" | "google";

/**
 * Save the role and terms, then run the role's welcome steps. role, is_guest and email aren't
 * user-editable (column grants), so the admin client writes them. An admin is never downgraded.
 * `identifier` is the verified email (email, google) or phone (phone).
 */
export async function finishAccount(
  userId: string,
  { role, method, identifier, fullName }: { role: SignupRole; method: FinishMethod; identifier?: string | null; fullName?: string | null }
) {
  const { data: current } = await supabaseAdmin.from("profiles").select("role, full_name").eq("id", userId).single();
  const isAdmin = current?.role === "admin";
  const name = fullName?.trim();
  await supabaseAdmin
    .from("profiles")
    .update({
      ...(isAdmin ? {} : { role }),
      is_guest: false,
      // The code proved they own the phone (phone_verified gates the signup credit and texts).
      ...(method === "phone"
        ? { phone: identifier, phone_verified: true }
        : identifier
          ? { email: identifier.toLowerCase() }
          : {}),
      // Google gives a name; keep one the person already typed.
      ...(method === "google" && name && !current?.full_name ? { full_name: name.slice(0, 120) } : {}),
      terms_version: TERMS_VERSION,
      terms_accepted_at: new Date().toISOString(),
    })
    .eq("id", userId);

  const finalRole = isAdmin ? "admin" : role;
  // Vendors: a verified email or phone unlocks the $10 signup credit. It usually waits for the first
  // business save (it needs the business row); trying here covers a row that already exists.
  if (finalRole === "vendor") await grantSignupCredit(supabaseAdmin, userId);
  // Vendors who came through a referral link (/join?ref=CODE): save the code to their account.
  if (finalRole === "vendor") await captureReferralFromCookie(userId);
  // Couples: chats from vendors' public pages on this device move into Messages.
  const claimedChats = finalRole === "couple" ? await claimChatsFromCookies(userId) : 0;
  return { role: finalRole, claimedChats };
}
