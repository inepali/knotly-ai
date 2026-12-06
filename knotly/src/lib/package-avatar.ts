// src/lib/package-avatar.ts — the small image next to a package's name on its card.
// Pure and safe to import in the browser. See docs/specs/vendor-package-avatar-spec.md.
// Files live in the public "portfolio" area at {vendorId}/{uuid}-pkg.webp|jpg (not counted as portfolio
// photos; the -pkg suffix means a package image can never point at, or delete, a portfolio file).
import { portfolioUrl } from "./portfolio";

export const AVATAR_EDGE = 256; // stored square size; shown at 32px, so this covers retina screens
export const AVATAR_MAX_BYTES = 200 * 1024;

/** Storage path for a new package image. */
export const packageAvatarPath = (vendorId: string, fileId: string, contentType: string) =>
  `${vendorId}/${fileId}-pkg.${contentType === "image/jpeg" ? "jpg" : "webp"}`;

/** A file this vendor may set as a package image: {vendorId}/{uuid}-pkg.webp|jpg. */
export function isOwnPackageAvatarPath(vendorId: string, path: string) {
  const m = path.match(/^([0-9a-f-]{36})\/[0-9a-f-]{36}-pkg\.(webp|jpg)$/);
  return !!m && m[1] === vendorId;
}

/**
 * The package's own image, or null, meaning "show the Knotly mark". The vendor's logo is never
 * used here. `version` (avatar_updated_at) busts caches after a replace.
 */
export function packageAvatarUrl(pkg: { avatar_path?: string | null; avatar_updated_at?: string | null }, base = "") {
  if (!pkg.avatar_path) return null;
  const url = portfolioUrl(pkg.avatar_path, base);
  return pkg.avatar_updated_at ? `${url}?v=${encodeURIComponent(pkg.avatar_updated_at)}` : url;
}

/** The centered square of a width × height image (what the avatar keeps). */
export function centerSquare(width: number, height: number) {
  const side = Math.min(width, height);
  return { sx: Math.floor((width - side) / 2), sy: Math.floor((height - side) / 2), side };
}

export const packageAvatarAlt = (packageName: string, business?: string | null) =>
  business ? `${packageName} package, ${business}` : `${packageName} package`;
