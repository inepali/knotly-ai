# Vendor Package Avatar

## Overview

Each package card on the vendor's public page shows a small icon next to the package name (top-left of the card). Today every card shows the same default Knotly mark. This spec lets a vendor set an **avatar per package**, so "Essential" and "Signature" can each carry their own image.

The avatar shows wherever the package card renders:

| Where | Who sees it |
|---|---|
| Public vendor page `/vendors/[slug]` (Packages section) | Anyone, including search engines |
| Couple-only vendor page / opened estimate | Couples who opened the vendor's estimate |
| Vendor dashboard → Packages (editor preview) | The vendor |

Form-first: a field on the existing Packages editor, backed by `src/lib/actions/vendor-package-avatar.ts`. No AI.

## Decisions (Dec 2026)
- **Upload a photo**, not pick from an icon set. Vendors usually want their own work or logo here.
- **Optional.** No package avatar → the **Knotly mark** (today's default). The vendor's logo is not used as a fallback, so nothing changes for vendors who skip it.
- **One avatar per package.** Add-ons don't get one in this pass.
- **Doesn't count** against the 25-photo portfolio cap.

## Requirements

### Packages editor (`/vendor/dashboard/packages`)
- Each saved package row gets a round 56px avatar slot at the top, above the name field.
  - Empty: dashed circle with an upload icon, label "Add image".
  - Set: the image, with a small menu: **Replace** · **Pick from portfolio** · **Remove**.
- **Pick from portfolio** opens a sheet of the vendor's portfolio thumbnails. Choosing one makes a cropped copy (no shared file, so deleting the portfolio photo doesn't break the package).
- The **center square** of the image is kept automatically (no crop dialog in this pass). Helper text under the slot says so.
- The image control appears once the package has been saved (it saves on its own, so it needs a package id).
- Live preview: the card preview in the editor updates right away.
- Saving the image saves immediately (doesn't wait for the main Save button), like the portfolio uploads. Remove asks for confirm.

### Image rules
- Accept JPEG, PNG, WebP, HEIC (where the browser decodes it), up to 10 MB in.
- Browser resizes to **256×256** WebP (q 0.85), JPEG fallback, same pipeline as `PortfolioEditor`. Stored file ≤ 200 KB.
- Rendered at 32px on cards (CSS `object-fit: cover`, `rounded-full`), so 256px covers retina with room to spare.

### Data
Migration `20261206120000_package_avatar.sql` on `vendor_packages`:
- `avatar_path text null` — storage path, not URL (same rule as everything else).
- `avatar_updated_at timestamptz null` — cache-busting on the public page.
- RLS unchanged: vendor writes own rows; anyone reads a published vendor's packages.

### Storage
- Public image, so it goes in the **`portfolio`** area (public, served via `/media/portfolio/...`). Path: `{vendor_id}/{uuid}-pkg.webp|jpg`. The `-pkg` suffix keeps package images apart from portfolio photos, so a vendor can't point a package at a portfolio file and then delete it by removing the package image. It still passes the `/media` route's path-shape check. A DB `check` enforces the shape.
- Upload through the storage module (`src/lib/storage`): server action `requestPackageAvatarUpload(packageId)` checks the vendor owns the package → presigned PUT (content type signed, 5 min).
- `setPackageAvatar(packageId, path)` runs `head()` to confirm size/type, writes `avatar_path`, then **deletes the previous file**.
- Remove → clears the column and deletes the file. Deleting a package deletes its avatar file (`deletePackageAndAvatar` wraps `deletePackage`; the file stays if the delete is refused).
- Works on today's Supabase Storage too: `supabaseStore` handles it until the `portfolio` area flips to R2.

### Public card
- `PackageAvatar` (in `Offer.tsx`) uses `packageAvatarUrl(pkg)` from `src/lib/package-avatar.ts`: the package image URL (with `?v=avatar_updated_at`), or `null`, which renders the Knotly mark.
- `alt`: "{Package name} package, {Business}". The Knotly mark stays `aria-hidden`.
- `loading="lazy"`, fixed 32×32 width/height so cards don't shift.

## Tests
- Upload refused for a package the vendor doesn't own; refused when `head()` type/size is wrong (file deleted).
- Replace deletes the old file; remove clears column and file; package delete removes the file.
- Package images use their own `-pkg` paths; portfolio photo paths are refused.
- `packageAvatarUrl`: package avatar when set, Knotly mark otherwise (never the vendor logo).
- Portfolio cap unaffected by package avatars.

## Not in this pass
- A crop dialog (drag + zoom). Center-square crop for now; needs a crop library.
- Icon/emoji picker as an alternative to uploads.
- Avatars on add-ons.
- Showing the package avatar on the estimate teaser card.

## Open questions
None right now.

### Resolved (Dec 2026)
- ~~Upload vs icon set~~ **Upload** (icon picker stays out of scope).
- ~~Fallback~~ **Knotly mark** when a package has no avatar.

## As built (Dec 2026)
- Migration `20261206120000_package_avatar.sql`; `src/lib/package-avatar.ts`; `src/lib/actions/vendor-package-avatar.ts`; `PackageAvatarField` in the Packages editor; `PackageAvatar` in `Offer.tsx`; selects updated on the public vendor page, couple vendor page and Packages page.
- Tests: `src/lib/package-avatar.test.ts`, `src/lib/actions/vendor-package-avatar.test.ts`.

## References
- `vendor-portfolio-spec.md`: resize pipeline, public read rule, `PortfolioEditor`
- `r2-storage-migration-spec.md`: storage module, `portfolio` area, `/media` route, server-issued uploads
- `form-first-migration-spec.md`: Packages page, `savePackages`
- `seo-listing-pages-spec.md`: public vendor page
