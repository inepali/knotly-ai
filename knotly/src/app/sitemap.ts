// src/app/sitemap.ts — /sitemap.xml: the home page, live blog posts, the listing pages that have enough vendors to
// be indexed (see MIN_INDEXABLE_VENDORS), and every public vendor's page with its portfolio photos
// (image entries help the photos show in Google Images).
import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";
import { vendorPath } from "@/lib/vendor-seo";
import { cityPath, isIndexable, isIndexableVendor, listingPath } from "@/lib/listing";
import { activeCities, listedVendors } from "@/lib/public-listing";
import { portfolioUrl } from "@/lib/portfolio";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isPublicRelease } from "@/lib/release";
import { vendorLandingUrl } from "@/lib/vendor-landing";
import { FAQ_UPDATED_AT } from "@/lib/faq";
import { livePostsForSitemap } from "@/lib/blog-public";
import { postPath } from "@/lib/blog";
import { mediaUrl } from "@/lib/storage/areas";

/** Photos listed per vendor page (cover first). Google reads up to 1,000 per URL; a few is plenty. */
const IMAGES_PER_VENDOR = 10;

/** Portfolio photo paths by vendor, cover first then the vendor's order. Empty if the read fails. */
async function photosByVendor(vendorIds: string[]) {
  const out = new Map<string, string[]>();
  if (!vendorIds.length) return out;
  const { data, error } = await supabaseAdmin
    .from("vendor_portfolio_images")
    .select("vendor_id, storage_path, is_cover, sort_order")
    .in("vendor_id", vendorIds)
    .order("is_cover", { ascending: false })
    .order("sort_order");
  if (error) {
    console.error("[sitemap] portfolio images", error.message);
    return out;
  }
  for (const row of (data ?? []) as { vendor_id: string; storage_path: string }[]) {
    const list = out.get(row.vendor_id) ?? [];
    if (list.length < IMAGES_PER_VENDOR) out.set(row.vendor_id, [...list, row.storage_path]);
  }
  return out;
}

export const dynamic = "force-dynamic"; // read the current vendors on each request

type Entry = MetadataRoute.Sitemap[number];

const latest = (dates: (string | null)[]) => {
  const t = Math.max(...dates.map((d) => (d ? Date.parse(d) : 0)));
  return t > 0 ? new Date(t) : undefined;
};

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  // Test vendors never come back in production; thin vendor pages (no bio, priced package or photo)
  // are left out too, and don't count toward a listing's threshold (SEO pass 2).
  const rows = (await listedVendors(null)).filter(isIndexableVendor); // [] if the migration hasn't run yet
  const home: Entry = { url: base, lastModified: latest(rows.map((r) => r.updated_at)), changeFrequency: "weekly", priority: 1 };
  // Before public release "/" is the vendor page and /for-vendors points to it, so only "/" is listed.
  const forVendors: Entry[] = vendorLandingUrl(base) === base ? [] : [{ url: `${base}/for-vendors`, changeFrequency: "monthly", priority: 0.9 }];
  const contact: Entry = { url: `${base}/contact`, changeFrequency: "yearly", priority: 0.3 };
  const faq: Entry = { url: `${base}/faq`, lastModified: new Date(`${FAQ_UPDATED_AT}T12:00:00Z`), changeFrequency: "monthly", priority: 0.7 };
  // Before public release the couple page lives at /for-couples ("/" shows /for-vendors); after, it's "/".
  const forCouples: Entry[] = isPublicRelease() ? [] : [{ url: `${base}/for-couples`, changeFrequency: "monthly", priority: 0.8 }];
  const legal: Entry[] = ["/terms", "/privacy"].map((p) => ({ url: `${base}${p}`, changeFrequency: "yearly", priority: 0.2 }));
  // Blog (admin-blog-spec.md): /blog once a post is live, and each live post.
  const posts = await livePostsForSitemap();
  const blog: Entry[] = posts.length
    ? [
        { url: `${base}/blog`, lastModified: latest(posts.map((p) => p.modified_at ?? p.publish_at)), changeFrequency: "weekly", priority: 0.6 },
        ...posts.map((p) => ({
          url: `${base}${postPath(p.slug)}`,
          lastModified: latest([p.modified_at, p.publish_at]),
          changeFrequency: "monthly" as const,
          priority: 0.6,
          ...(p.cover_path && { images: [mediaUrl("sites", p.cover_path, base)] }),
        })),
      ]
    : [];
  if (!rows.length) return [home, ...forVendors, ...forCouples, faq, contact, ...legal, ...blog];

  // Listing pages: one per (city, category) with enough vendors. Switched-off metros are left out
  // (metro-areas-spec.md); their vendors' own pages stay below.
  const on = new Set((await activeCities()).map((c) => c.slug));
  const listings = new Map<string, typeof rows>();
  for (const r of rows.filter((x) => on.has(x.listing_metro))) {
    const key = `${r.listing_metro}|${r.category}`;
    listings.set(key, [...(listings.get(key) ?? []), r]);
  }
  const indexable = [...listings.values()].filter((group) => isIndexable(group.length));
  const listingPages: Entry[] = indexable.map((group) => ({
    url: `${base}${listingPath(group[0].listing_metro, group[0].category)}`,
    lastModified: latest(group.map((r) => r.updated_at)),
    changeFrequency: "daily",
    priority: 0.8,
  }));

  // City pages: any city with at least one indexable category page.
  const cities = [...new Set(indexable.map((group) => group[0].listing_metro))];
  const cityPages: Entry[] = cities.map((slug) => ({
    url: `${base}${cityPath(slug)}`,
    lastModified: latest(rows.filter((r) => r.listing_metro === slug).map((r) => r.updated_at)),
    changeFrequency: "daily",
    priority: 0.8,
  }));
  const index: Entry[] = cities.length
    ? [{ url: `${base}/wedding-vendors`, lastModified: latest(rows.map((r) => r.updated_at)), changeFrequency: "weekly", priority: 0.6 }]
    : [];

  // Vendor pages: each public vendor once (they appear in several cities' listings).
  const photos = await photosByVendor([...new Set(rows.map((r) => r.vendor_id))]);
  const seen = new Set<string>();
  const vendorPages: Entry[] = rows.flatMap((r) => {
    if (seen.has(r.vendor_id)) return [];
    seen.add(r.vendor_id);
    const path = vendorPath({ slug: r.slug, metro_slug: r.home_metro, category: r.category });
    return path
      ? [
          {
            url: `${base}${path}`,
            lastModified: r.updated_at ? new Date(r.updated_at) : undefined,
            changeFrequency: "weekly" as const,
            priority: 0.7,
            ...(photos.get(r.vendor_id)?.length && { images: photos.get(r.vendor_id)!.map((p) => portfolioUrl(p, base)) }),
          },
        ]
      : [];
  });

  return [home, ...forVendors, ...forCouples, faq, contact, ...legal, ...blog, ...index, ...cityPages, ...listingPages, ...vendorPages];
}
