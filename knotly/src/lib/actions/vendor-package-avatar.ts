// src/lib/actions/vendor-package-avatar.ts — the optional image on each package card.
// Same flow as portfolio photos: the browser crops and shrinks the image, asks for a one-time
// upload ticket, sends the file straight to storage, then setPackageAvatar verifies and records it.
// Files live in the public "portfolio" area; they don't count toward the portfolio limit.
// See docs/specs/vendor-package-avatar-spec.md.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { fail, ok, parseInput, type Sb } from "./result";
import { deletePackage } from "./vendor-profile";
import { AVATAR_MAX_BYTES, isOwnPackageAvatarPath, packageAvatarPath } from "@/lib/package-avatar";
import { removeObjects, uploadProblem, uploadTicket, verifyUpload } from "@/lib/storage";

const PackageId = z.uuid("That package doesn't exist.");

export const RequestPackageAvatarUploadInput = z.object({
  packageId: PackageId,
  contentType: z.enum(["image/webp", "image/jpeg"]),
  bytes: z.number().int().positive(),
});
export type RequestPackageAvatarUploadInput = z.input<typeof RequestPackageAvatarUploadInput>;

export const SetPackageAvatarInput = z.object({ packageId: PackageId, path: z.string().max(200) });
export type SetPackageAvatarInput = z.input<typeof SetPackageAvatarInput>;

export const PackageIdInput = z.object({ packageId: PackageId });
export type PackageIdInput = z.input<typeof PackageIdInput>;

const TABLE = "vendor_packages";

/** The vendor's own package (and its current image), or null. */
async function ownPackage(sb: Sb, userId: string, packageId: string) {
  const { data } = await sb.from(TABLE).select("id, avatar_path").eq("id", packageId).eq("vendor_id", userId).maybeSingle();
  return (data as { id: string; avatar_path: string | null } | null) ?? null;
}

/** A one-time upload ticket for this package's image, in the vendor's folder. */
export async function requestPackageAvatarUpload(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(RequestPackageAvatarUploadInput, input);
  if (!p.ok) return p;
  const { packageId, contentType, bytes } = p.data;
  if (bytes > AVATAR_MAX_BYTES) return fail("That image is too large.");
  const problem = uploadProblem("portfolio", contentType, bytes);
  if (problem) return fail(problem);
  if (!(await ownPackage(sb, userId, packageId))) return fail("Package not found.");
  const path = packageAvatarPath(userId, randomUUID(), contentType);
  const ticket = await uploadTicket("portfolio", path, { contentType, bytes });
  return ok({ path, ticket });
}

/** Point the package at an image the browser just uploaded. The previous image is deleted. */
export async function setPackageAvatar(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(SetPackageAvatarInput, input);
  if (!p.ok) return p;
  const { packageId, path } = p.data;
  if (!isOwnPackageAvatarPath(userId, path)) return fail("That upload doesn't belong to your account.");

  const pkg = await ownPackage(sb, userId, packageId);
  if (!pkg) {
    await removeObjects("portfolio", [path]);
    return fail("Package not found.");
  }
  const problem = await verifyUpload("portfolio", path);
  if (problem) {
    await removeObjects("portfolio", [path]);
    return fail(problem);
  }

  const { data, error } = await sb
    .from(TABLE)
    .update({ avatar_path: path, avatar_updated_at: new Date().toISOString() })
    .eq("id", packageId)
    .eq("vendor_id", userId)
    .select("id");
  if (error || !data?.length) {
    await removeObjects("portfolio", [path]);
    return fail(error ? error.message : "Package not found.");
  }
  if (pkg.avatar_path && pkg.avatar_path !== path) await removeObjects("portfolio", [pkg.avatar_path]);
  return ok({ path });
}

/** Back to the Knotly mark: clear the image and delete its file. */
export async function removePackageAvatar(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(PackageIdInput, input);
  if (!p.ok) return p;
  const pkg = await ownPackage(sb, userId, p.data.packageId);
  if (!pkg) return fail("Package not found.");
  if (!pkg.avatar_path) return ok({ removed: false });
  const { error } = await sb
    .from(TABLE)
    .update({ avatar_path: null, avatar_updated_at: new Date().toISOString() })
    .eq("id", pkg.id)
    .eq("vendor_id", userId);
  if (error) return fail(error.message);
  await removeObjects("portfolio", [pkg.avatar_path]);
  return ok({ removed: true });
}

/** deletePackage, plus the package's image file (the row's path goes with the row). */
export async function deletePackageAndAvatar(sb: Sb, userId: string, input: unknown) {
  const p = parseInput(z.object({ id: PackageId }), input);
  if (!p.ok) return p;
  const pkg = await ownPackage(sb, userId, p.data.id);
  const r = await deletePackage(sb, userId, input);
  if (r.ok && pkg?.avatar_path) await removeObjects("portfolio", [pkg.avatar_path]);
  return r;
}
