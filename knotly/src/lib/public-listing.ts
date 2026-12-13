// src/lib/public-listing.ts — who is public, and the reads behind the listing pages and sitemap.
// One place for the "public page" rule, so the vendor page, listings and sitemap always agree.
import "server-only";
import { cache } from "react";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { loadFounderIds } from "@/lib/founders";
import type { City } from "@/lib/listing";

/**
 * Every published vendor gets a free public page and shows in listings (pricing decision,
 * Nov 2026: vendors pay per opened estimate, not for visibility). The old plan gate
 * (vendors.listed_until, list_public_vendors' p_require_plan) stays in the database, unused,
 * in case subscriptions come back.
 */
export function isPublicVendor(v: { published: boolean | null }) {
  return !!v.published;
}

export type ListedVendor = {
  listing_metro: string;
  vendor_id: string;
  slug: string;
  business_name: string;
  category: string;
  bio: string | null;
  home_metro: string;
  service_radius_miles: number | null;
  min_price: number | null;
  updated_at: string | null;
  cover_thumb_path?: string | null; // from the portfolio migration
  /** Average stars (1 decimal) and count from client-written reviews; null/0 when none. */
  rating_avg?: number | string | null;
  rating_count?: number | null;
  /** "business" or "sole_prop" when the vendor is Verified; null otherwise. */
  verification_kind?: "business" | "sole_prop" | null;
  /** One of the first Founder Vendors (founder-vendors-spec.md). Filled in by listedVendors. */
  founder?: boolean;
  /** Knotly Score (0–100); null until the vendor has 3 client reviews. */
  knotly_score?: number | null;
  /** SEO pass 2: facts for isIndexableVendor (lib/listing). Test vendors only come back on Preview/dev. */
  is_test?: boolean | null;
  bio_length?: number | null;
  package_count?: number | null;
  photo_count?: number | null;
};

/**
 * Test vendors are left out of listings, counts and the sitemap in production. Preview/dev set
 * SHOW_TEST_VENDORS=1 to see them (their pages stay noindex either way).
 */
export const showTestVendors = (env: Record<string, string | undefined> = process.env) =>
  (env.SHOW_TEST_VENDORS ?? "").trim() === "1";

/** Public vendors who serve a city (based there or within their service radius). Null = every city. */
export const listedVendors = cache(async (metro: string | null): Promise<ListedVendor[]> => {
  const { data, error } = await supabaseAdmin.rpc("list_public_vendors", {
    p_metro: metro,
    p_require_plan: false,
    p_include_test: showTestVendors(),
  });
  if (error) {
    console.error("[listing] list_public_vendors", error.message);
    return [];
  }
  const founders = await loadFounderIds(supabaseAdmin);
  return ((data ?? []) as ListedVendor[]).map((v) => ({ ...v, founder: founders.has(v.vendor_id) }));
});

/** Every metro, switched-off ones included (their pages still render, as noindex). */
export const allCities = cache(async (): Promise<City[]> => {
  const full = await supabaseAdmin.from("metros").select("slug, name, state, lat, lng, active").order("name");
  if (!full.error) return (full.data ?? []) as City[];
  // Before the metros migration (no active column): every metro is on.
  const { data } = await supabaseAdmin.from("metros").select("slug, name, state, lat, lng").order("name");
  return (data ?? []) as City[];
});

/** Metros an admin hasn't switched off: what the index, nearby links and sitemap show. */
export const activeCities = cache(async (): Promise<City[]> => (await allCities()).filter((c) => c.active !== false));

export const cityBySlug = cache(async (slug: string) => (await allCities()).find((c) => c.slug === slug) ?? null);
