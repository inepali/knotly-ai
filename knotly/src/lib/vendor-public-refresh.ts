// src/lib/vendor-public-refresh.ts — public vendor pages are cached for 24 hours. When a vendor
// changes something, refresh the pages that show them (their page, their listing, their city and
// /wedding-vendors) so a reload shows the change, and leave a short-lived note for the dashboard.
import "server-only";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { vendorPath } from "@/lib/vendor-seo";
import { cityPath, listingPath } from "@/lib/listing";
import { PUBLIC_SAVED_COOKIE_NAME } from "@/components/dashboard/public-page-saved";

/** Set after a save while the vendor is published; holds their public path for the notice. */
export const PUBLIC_SAVED_COOKIE = PUBLIC_SAVED_COOKIE_NAME;

export type VendorPlace = { slug: string | null; metro_slug: string | null; category: string | null; published: boolean | null };

export async function vendorPlace(vendorId: string): Promise<VendorPlace | null> {
  const { data } = await supabaseAdmin.from("vendors").select("slug, metro_slug, category, published").eq("id", vendorId).maybeSingle();
  return (data as VendorPlace | null) ?? null;
}

/** Public paths that show this vendor. */
export function vendorPublicPaths(v: VendorPlace | null): string[] {
  if (!v?.metro_slug || !v.category) return [];
  const own = vendorPath({ slug: v.slug, metro_slug: v.metro_slug, category: v.category });
  return [...(own ? [own] : []), listingPath(v.metro_slug, v.category), cityPath(v.metro_slug), "/wedding-vendors"];
}

/**
 * Refresh the vendor's public pages. Pass `before` when the save can move them (city, category,
 * slug), so the old addresses are refreshed too. `notify` leaves the dashboard notice; leave it
 * off when someone else made the change (a couple's review, an admin).
 */
export async function refreshVendorPublicPages(vendorId: string, opts: { before?: VendorPlace | null; notify?: boolean } = {}) {
  try {
    const now = await vendorPlace(vendorId);
    const paths = new Set([...vendorPublicPaths(opts.before ?? null), ...vendorPublicPaths(now)]);
    for (const p of paths) revalidatePath(p);
    const own = now?.published ? vendorPath({ slug: now.slug, metro_slug: now.metro_slug, category: now.category ?? "" }) : null;
    if (opts.notify && own) (await cookies()).set(PUBLIC_SAVED_COOKIE, own, { maxAge: 120, path: "/", sameSite: "lax" });
  } catch (e) {
    // Never fail a save over this; the page catches up within 24 hours.
    console.error("[vendor-public-refresh]", e);
  }
}
