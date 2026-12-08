import { describe, expect, it } from "vitest";
import { CATEGORY_SLUGS } from "./categories";
import {
  coupleCtaLink,
  indexableGaps,
  isIndexableVendor,
  MIN_INDEXABLE_BIO,
  cityPath,
  countByCategory,
  dailySeed,
  isIndexable,
  listingCopy,
  listingFaq,
  listingJsonLd,
  listingNoun,
  listingPath,
  lowerNoun,
  nearbyCities,
  priceStats,
  ratingSummary,
  seededShuffle,
  weddingPrefillPath,
} from "./listing";

const charlotte = { slug: "charlotte-nc", name: "Charlotte", state: "NC", lat: 35.2271, lng: -80.8431 };
const raleigh = { slug: "raleigh-nc", name: "Raleigh", state: "NC", lat: 35.7796, lng: -78.6382 };
const greenville = { slug: "greenville-sc", name: "Greenville", state: "SC", lat: 34.8526, lng: -82.394 };

describe("addresses", () => {
  it("builds city and listing paths under /wedding-vendors", () => {
    expect(cityPath("charlotte-nc")).toBe("/wedding-vendors/charlotte-nc");
    expect(listingPath("charlotte-nc", "hair_stylist")).toBe("/wedding-vendors/charlotte-nc/hair-stylist");
  });
});

describe("listingNoun", () => {
  it("has a search-style name for every category", () => {
    for (const c of CATEGORY_SLUGS) expect(listingNoun(c)).not.toMatch(/_/);
  });
  it("reads like a search", () => {
    expect(listingNoun("photographer")).toBe("Wedding Photographers");
    expect(listingNoun("wedding_planner")).toBe("Wedding Planners"); // not "Wedding Wedding Planners"
  });
  it("keeps acronyms when lower-cased", () => {
    expect(lowerNoun("Wedding DJs")).toBe("wedding DJs");
  });
});

describe("isIndexable", () => {
  it("needs at least 3 vendors", () => {
    expect([0, 1, 2, 3, 10].map(isIndexable)).toEqual([false, false, false, true, true]);
  });
});

describe("dailySeed", () => {
  it("uses the Charlotte date, not UTC", () => {
    // 2026-11-27 02:00 UTC is still the 26th in New York.
    expect(dailySeed(new Date("2026-11-27T02:00:00Z"))).toBe("2026-11-26");
  });
});

describe("seededShuffle", () => {
  const ids = Array.from({ length: 20 }, (_, i) => `v${i}`);
  const key = (s: string) => s;

  it("is the same all day", () => {
    expect(seededShuffle(ids, "2026-11-26", key)).toEqual(seededShuffle([...ids].reverse(), "2026-11-26", key));
  });
  it("changes from day to day and keeps everyone", () => {
    const a = seededShuffle(ids, "2026-11-26", key);
    const b = seededShuffle(ids, "2026-11-27", key);
    expect(a).not.toEqual(b);
    expect([...b].sort()).toEqual([...ids].sort());
  });
  it("doesn't reshuffle everyone when a vendor joins", () => {
    const before = seededShuffle(ids, "d", key);
    const after = seededShuffle([...ids, "new"], "d", key).filter((x) => x !== "new");
    expect(after).toEqual(before);
  });
});

describe("priceStats", () => {
  it("needs enough prices to be fair", () => {
    expect(priceStats([1000, 2000])).toBeNull();
    expect(priceStats([1000, null, 0, 2000])).toBeNull();
  });
  it("returns low, median and high", () => {
    expect(priceStats([3000, 1000, 2000])).toEqual({ low: 1000, median: 2000, high: 3000, count: 3 });
    expect(priceStats([1000, 2000, 3000, 4000])).toMatchObject({ median: 2500 });
  });
});

describe("listingCopy", () => {
  const stats = { low: 1200, median: 2400, high: 5000, count: 4 };
  it("puts the count and year in the title once the page is indexable", () => {
    const c = listingCopy({ category: "photographer", city: charlotte, count: 4, stats, year: 2026 });
    expect(c.h1).toBe("Wedding Photographers in Charlotte, NC");
    expect(c.title).toBe("4 Wedding Photographers in Charlotte, NC (2026) | Knotly");
    expect(c.intro).toContain("$1,200 to $5,000");
    expect(c.description.length).toBeLessThanOrEqual(160);
  });
  it("leaves the count out of thin pages", () => {
    const c = listingCopy({ category: "dj", city: charlotte, count: 2, stats: null, year: 2026 });
    expect(c.title).toBe("Wedding DJs in Charlotte, NC | Knotly");
    expect(c.intro).toContain("2 wedding DJs");
  });
  it("has copy for an empty page", () => {
    expect(listingCopy({ category: "dj", city: charlotte, count: 0, stats: null, year: 2026 }).intro).toMatch(/still adding/);
  });
});

describe("listingFaq", () => {
  it("adds the price question only with real numbers", () => {
    expect(listingFaq({ category: "dj", city: charlotte, stats: null })).toHaveLength(2);
    const faq = listingFaq({ category: "dj", city: charlotte, stats: { low: 500, median: 900, high: 2000, count: 5 } });
    expect(faq[0].q).toBe("How much do wedding DJs cost in Charlotte?");
    expect(faq[0].a).toContain("$900");
  });
});

describe("nearbyCities", () => {
  it("orders other cities by distance", () => {
    expect(nearbyCities(charlotte, [raleigh, charlotte, greenville]).map((c) => c.slug)).toEqual(["greenville-sc", "raleigh-nc"]);
  });
});

describe("countByCategory", () => {
  it("counts in display order and skips empty categories", () => {
    const rows = [{ category: "dj" }, { category: "photographer" }, { category: "dj" }];
    expect(countByCategory(rows, ["venue", "photographer", "dj"])).toEqual([
      { category: "photographer", count: 1 },
      { category: "dj", count: 2 },
    ]);
  });
});

describe("listingJsonLd", () => {
  it("has breadcrumbs and a numbered item list", () => {
    const ld = listingJsonLd({
      crumbs: [
        { name: "Home", url: "https://k.test" },
        { name: "Charlotte, NC", url: "https://k.test/wedding-vendors/charlotte-nc" },
      ],
      name: "Wedding DJs in Charlotte, NC",
      url: "https://k.test/wedding-vendors/charlotte-nc/dj",
      items: [{ name: "A", url: "https://k.test/a" }],
    });
    const [crumbs, list] = ld["@graph"] as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(crumbs.itemListElement[1]).toMatchObject({ position: 2, name: "Charlotte, NC" });
    expect(list).toMatchObject({ "@type": "ItemList", numberOfItems: 1 });
    expect(list.itemListElement[0]).toMatchObject({ position: 1, url: "https://k.test/a" });
  });
});

describe("weddingPrefillPath", () => {
  it("carries the city and vendor type to Our Wedding", () => {
    expect(weddingPrefillPath("charlotte-nc", "hair-stylist")).toBe("/client/dashboard/our-wedding?metro=charlotte-nc&need=hair_stylist");
  });
  it("drops anything that isn't a plain slug", () => {
    expect(weddingPrefillPath("https://evil.example", "dj")).toBe("/client/dashboard/our-wedding?need=dj");
    expect(weddingPrefillPath(undefined, "../x")).toBeNull();
  });
});

describe("ratingSummary", () => {
  it("formats an average and count from the database", () => {
    expect(ratingSummary("4.75", 12)).toEqual({
      value: 4.8,
      count: 12,
      text: "4.8 (12 reviews)",
      label: "Rated 4.8 out of 5 from 12 client reviews",
    });
    expect(ratingSummary(5, 1)?.text).toBe("5.0 (1 review)");
  });
  it("hides vendors nobody has rated, and bad data", () => {
    expect(ratingSummary(null, 0)).toBeNull();
    expect(ratingSummary(undefined, undefined)).toBeNull();
    expect(ratingSummary(4.5, 0)).toBeNull();
    expect(ratingSummary(7, 3)).toBeNull();
  });
});

// SEO pass 2 -----------------------------------------------------------------------------------------

describe("isIndexableVendor", () => {
  const ok = { is_test: false, bio_length: MIN_INDEXABLE_BIO, package_count: 1, photo_count: 1 };
  it("needs a real vendor with a bio, a priced package and a photo", () => {
    expect(isIndexableVendor(ok)).toBe(true);
  });
  it("fails on each missing piece on its own", () => {
    expect(isIndexableVendor({ ...ok, is_test: true })).toBe(false);
    expect(isIndexableVendor({ ...ok, bio_length: MIN_INDEXABLE_BIO - 1 })).toBe(false);
    expect(isIndexableVendor({ ...ok, package_count: 0 })).toBe(false);
    expect(isIndexableVendor({ ...ok, photo_count: 0 })).toBe(false);
  });
  it("fails closed when the facts are missing", () => {
    expect(isIndexableVendor({})).toBe(false);
  });
  it("lists what's missing for the vendor", () => {
    expect(indexableGaps(ok)).toEqual([]);
    expect(indexableGaps({})).toHaveLength(3);
  });
});

describe("coupleCtaLink", () => {
  const id = "374b5136-0c8f-4a82-b4cd-747bfcf6fc50";
  it("sends couples to sign up with the city and type once couples are open", () => {
    expect(coupleCtaLink({ open: true, metro: "charlotte-nc", category: "photographer" })).toEqual({
      href: "/signup?role=couple&metro=charlotte-nc&need=photographer",
      label: "Get free estimates",
    });
  });
  it("sends them to the waitlist in Phase 1, keeping city, type and vendor", () => {
    expect(coupleCtaLink({ open: false, metro: "charlotte-nc", category: "photographer", vendorId: id })).toEqual({
      href: `/coming-soon?metro=charlotte-nc&need=photographer&vendor=${id}`,
      label: "Get notified when we open",
    });
    expect(coupleCtaLink({ open: false }).href).toBe("/coming-soon");
  });
  it("drops values that aren't well formed", () => {
    expect(coupleCtaLink({ open: true, metro: "../x", category: "dj", vendorId: "nope" }).href).toBe("/signup?role=couple&need=dj");
  });
});
