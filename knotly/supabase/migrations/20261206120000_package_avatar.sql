-- vendor-package-avatar-spec.md: an optional small image per package, shown next to the package
-- name on the public vendor page and opened estimates. No image → the Knotly mark (no column).
-- The file lives in the public "portfolio" storage area at {vendor_id}/{uuid}-pkg.webp|jpg (the suffix keeps
-- it apart from portfolio photos, so clearing a package image can never delete a portfolio file), but it is
-- not a portfolio row, so it doesn't count toward the 25-photo limit. RLS is unchanged: the vendor
-- writes their own packages; anyone reads a published vendor's packages.
alter table vendor_packages
  add column if not exists avatar_path text
    check (avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}-pkg\.(webp|jpg)$'),
  add column if not exists avatar_updated_at timestamptz;
