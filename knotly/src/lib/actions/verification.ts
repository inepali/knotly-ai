// src/lib/actions/verification.ts — vendor verification actions (vendor and admin sides).
// The EIN is fingerprinted here with an HMAC (EIN_HASH_KEY) and only the hash + last 4 go to the
// database; the full number is never stored or logged.
import { createHmac } from "node:crypto";
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";
import { BusinessIdentityInput, isBookingUrl, type VerificationStatus } from "@/lib/verification";

/** HMAC-SHA256 of the 9 digits. Throws when the key isn't configured (never fall back to a plain hash). */
export function einHash(ein9: string, key = process.env.EIN_HASH_KEY): string {
  if (!key || key.trim().length < 32) throw new Error("EIN_HASH_KEY isn't set.");
  return createHmac("sha256", key.trim()).update(`ein:${ein9}`).digest("hex");
}

/** Documents live at "{vendorId}/ein-{random}.{ext}" in the private "verification" area. */
export const verificationDocPath = (vendorId: string, ext: "pdf" | "jpg" | "png", rand: string) =>
  `${vendorId}/ein-${rand}.${ext}`;
export const isOwnDocPath = (vendorId: string, path: string) =>
  new RegExp(`^${vendorId}/ein-[A-Za-z0-9-]{8,64}\\.(pdf|jpg|png)$`).test(path);

export async function getVerification(sb: Sb) {
  const { data, error } = await sb.rpc("vendor_verification_status");
  if (error) return fail(error.message);
  const row = (Array.isArray(data) ? data[0] : data) as VerificationStatus | null;
  return ok(row);
}

export async function markCallBooked(sb: Sb) {
  const { error } = await sb.rpc("vendor_mark_call_booked");
  return error ? fail(error.message) : ok(true);
}

/**
 * Save the registered-business details. `admin` is the service-role client (the database function
 * is server-only); the caller has already checked `userId` is a vendor and the upload is verified.
 */
export async function submitBusinessIdentity(admin: Sb, userId: string, input: unknown, key?: string) {
  const p = parseInput(BusinessIdentityInput, input);
  if (!p.ok) return p;
  if (!isOwnDocPath(userId, p.data.docPath)) return fail("Upload your document again.");
  let hash: string;
  try {
    hash = einHash(p.data.ein, key);
  } catch {
    console.error("[verification] EIN_HASH_KEY missing");
    return fail("Business checks aren't available right now. Please try again later.");
  }
  const { error } = await admin.rpc("submit_business_identity", {
    p_vendor: userId,
    p_legal_name: p.data.legalName,
    p_line1: p.data.line1,
    p_city: p.data.city,
    p_state: p.data.state,
    p_zip: p.data.zip,
    p_ein_last4: p.data.ein.slice(-4),
    p_ein_hash: hash,
    p_doc_path: p.data.docPath,
  });
  if (error) {
    if (/ein_taken/.test(error.message)) return fail("This business is already on Knotly. Contact support@knotly.net.");
    if (/already approved/.test(error.message)) return fail("Your business details are already approved.");
    return fail(error.message);
  }
  return ok({ einLast4: p.data.ein.slice(-4) });
}

// ---- Admin ---------------------------------------------------------------------------------------

const Uuid = z.uuid("Vendor not found.");
export const MarkCallDoneInput = z.object({
  vendorId: Uuid,
  spokeWith: z.string().trim().min(2, "Who did you speak with?").max(120),
  notes: z.string().trim().max(2000).optional(),
});
export const ReviewIdentityInput = z
  .object({ vendorId: Uuid, approve: z.boolean(), note: z.string().trim().max(1000).optional() })
  .refine((v) => v.approve || (v.note ?? "").length > 0, { message: "Tell the vendor what to fix.", path: ["note"] });
export const RevokeInput = z.object({ vendorId: Uuid, reason: z.string().trim().min(3, "Give a reason.").max(1000) });

export async function adminMarkCallDone(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(MarkCallDoneInput, input);
  if (!p.ok) return p;
  const { data, error } = await admin.rpc("admin_mark_call_done", {
    p_vendor: p.data.vendorId,
    p_admin: adminId,
    p_spoke_with: p.data.spokeWith,
    p_notes: p.data.notes ?? null,
  });
  return error ? fail(error.message) : ok({ verified: data === true });
}

export async function adminReviewIdentity(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(ReviewIdentityInput, input);
  if (!p.ok) return p;
  const { data, error } = await admin.rpc("admin_review_identity", {
    p_vendor: p.data.vendorId,
    p_admin: adminId,
    p_approve: p.data.approve,
    p_note: p.data.note ?? null,
  });
  return error ? fail(error.message) : ok({ verified: data === true });
}

export async function adminRevokeVerification(admin: Sb, adminId: string, input: unknown) {
  const p = parseInput(RevokeInput, input);
  if (!p.ok) return p;
  const { error } = await admin.rpc("admin_revoke_verification", {
    p_vendor: p.data.vendorId,
    p_admin: adminId,
    p_reason: p.data.reason,
  });
  return error ? fail(error.message) : ok(true);
}

export async function adminSetBookingUrl(admin: Sb, adminId: string, url: unknown) {
  const u = typeof url === "string" ? url.trim() : "";
  if (!isBookingUrl(u))
    return fail(
      "Use your Google appointment booking page link (it starts with https://calendar.app.google/), not a calendar share link."
    );
  const { error } = await admin.rpc("admin_set_setting", { p_admin: adminId, p_key: "verification_booking_url", p_value: u });
  return error ? fail(error.message) : ok(u);
}
