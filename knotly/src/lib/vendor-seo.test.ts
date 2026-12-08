import { describe, expect, it } from "vitest";
import {
  bioOpening,
  categoryFromParam,
  googleProfileUrl,
  categoryParam,
  jsonLdString,
  metaDescription,
  organizationNode,
  vendorDescription,
  vendorJsonLd,
  vendorPath,
  vendorTitle,
  weddingKind,
  websiteNode,
  type SeoVendor,
} from "./vendor-seo";

describe("vendor URLs", () => {
  it("builds the path from city, category and slug", () => {
    expect(vendorPath({ slug: "golden-hour-3f9a1c", metro_slug: "charlotte-nc", category: "photo_editor" })).toBe(
      "/wedding-vendors/charlotte-nc/photo-editor/golden-hour-3f9a1c"
    );
  });
  it("has no path until the vendor has a slug and a city", () => {
    expect(vendorPath({ slug: null, metro_slug: "charlotte-nc", category: "dj" })).toBeNull();
    expect(vendorPath({ slug: "x", metro_slug: null, category: "dj" })).toBeNull();
  });
  it("converts categories both ways and rejects unknown ones", () => {
    expect(categoryParam("hair_stylist")).toBe("hair-stylist");
    expect(categoryFromParam("hair-stylist")).toBe("hair_stylist");
    expect(categoryFromParam("unicorns")).toBeNull();
  });
});

describe("metaDescription", () => {
  it("uses the fallback when there is no bio", () => {
    expect(metaDescription("  ", "Fallback text")).toBe("Fallback text");
    expect(metaDescription(null, "Fallback text")).toBe("Fallback text");
  });
  it("keeps short text and tidies whitespace", () => {
    expect(metaDescription("We shoot\n\nweddings.", "x")).toBe("We shoot weddings.");
  });
  it("cuts long text at a word boundary within the limit", () => {
    const out = metaDescription("word ".repeat(100), "x");
    expect(out.length).toBeLessThanOrEqual(155);
    expect(out.endsWith("…")).toBe(true);
    expect(out).not.toMatch(/wor…$/);
  });
});

const vendor: SeoVendor = {
  name: "Golden Hour",
  category: "photographer",
  bio: "Documentary wedding photography.",
  website: "https://golden.example",
  url: "https://knotly.test/wedding-vendors/charlotte-nc/photographer/golden-1",
  homeUrl: "https://knotly.test",
  city: { name: "Charlotte", state: "NC" },
  radiusMiles: 50,
  packages: [
    { name: "Essential", description: null, price: 1500 },
    { name: "Full day", description: "8 hours", price: 3500 },
  ],
  reviews: [
    { author: "Priya", rating: 5, body: "Wonderful", verified: true },
    { author: "Sam", rating: 4, body: "Great", verified: true },
    { author: "Lee", rating: 5, body: "Lovely", verified: true },
    { author: "Self", rating: 5, body: "Great (written by the vendor)", verified: false },
  ],
};

describe("vendorJsonLd", () => {
  const graph = vendorJsonLd(vendor)["@graph"] as Record<string, unknown>[];
  const business = graph[0] as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  it("describes a local business with its area, offers and price range", () => {
    expect(business["@type"]).toBe("LocalBusiness");
    expect(business.areaServed).toEqual({ "@type": "City", name: "Charlotte, NC" });
    expect(business.priceRange).toBe("$1500-$3500");
    expect(business.makesOffer).toHaveLength(2);
    expect(business.makesOffer[0]).toMatchObject({ price: 1500, priceCurrency: "USD" });
  });
  it("marks up only client-verified reviews", () => {
    expect(business.aggregateRating).toMatchObject({ ratingValue: 4.7, reviewCount: 3 });
    expect(business.review).toHaveLength(3);
    expect(business.review.map((r: { author: { name: string } }) => r.author.name)).not.toContain("Self");
  });
  it("leaves out ratings when nothing is verified", () => {
    const none = vendorJsonLd({ ...vendor, reviews: [vendor.reviews[3]] })["@graph"][0] as Record<string, unknown>;
    expect(none.aggregateRating).toBeUndefined();
    expect(none.review).toBeUndefined();
  });
  it("leaves out ratings under 3 client reviews", () => {
    const two = vendorJsonLd({ ...vendor, reviews: vendor.reviews.slice(0, 2) })["@graph"][0] as Record<string, unknown>;
    expect(two.aggregateRating).toBeUndefined();
    expect(two.review).toBeUndefined();
  });
  it("lists the website and confirmed profiles as sameAs, once each", () => {
    const g = googleProfileUrl("ChIJabcdefghij", "Golden Hour");
    const b = vendorJsonLd({ ...vendor, sameAs: [g, "https://golden.example"] })["@graph"][0] as Record<string, unknown>;
    expect(b.sameAs).toEqual(["https://golden.example", g]);
  });
  it("names the listing breadcrumb with the visible words", () => {
    const crumbs = (vendorJsonLd({ ...vendor, listingName: "Wedding Photographers", listingUrl: "https://knotly.test/l" })["@graph"][1] as Record<string, any>) // eslint-disable-line @typescript-eslint/no-explicit-any
      .itemListElement;
    expect(crumbs[1].name).toBe("Wedding Photographers in Charlotte, NC");
  });
  it("adds breadcrumbs", () => {
    expect((graph[1] as Record<string, any>).itemListElement).toHaveLength(3); // eslint-disable-line @typescript-eslint/no-explicit-any
  });
  it("links breadcrumbs up to the city and category listing pages", () => {
    const withListings = vendorJsonLd({
      ...vendor,
      cityUrl: "https://knotly.test/wedding-vendors/charlotte-nc",
      listingUrl: "https://knotly.test/wedding-vendors/charlotte-nc/photographer",
    })["@graph"][1] as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(withListings.itemListElement.map((c: { item: string }) => c.item)).toEqual([
      "https://knotly.test",
      "https://knotly.test/wedding-vendors/charlotte-nc",
      "https://knotly.test/wedding-vendors/charlotte-nc/photographer",
      vendor.url,
    ]);
  });
  it("lists portfolio photos as images, only when there are some", () => {
    expect(business.image).toBeUndefined();
    const withPhotos = vendorJsonLd({ ...vendor, images: ["https://cdn/a.webp"] })["@graph"][0] as Record<string, unknown>;
    expect(withPhotos.image).toEqual(["https://cdn/a.webp"]);
  });
  it("escapes < so text can't close the script tag", () => {
    expect(jsonLdString({ a: "</script><b>" })).not.toContain("</script>");
  });
});

describe("vendor search title and snippet", () => {
  it("says 'wedding' once in the kind", () => {
    expect(weddingKind("Photographer")).toBe("Wedding Photographer");
    expect(weddingKind("Wedding Planner")).toBe("Wedding Planner");
  });
  it("adds the site name only when the title still fits", () => {
    expect(vendorTitle("Golden Hour", "Photographer", "Charlotte, NC", "Knotly")).toBe(
      "Golden Hour | Wedding Photographer in Charlotte, NC | Knotly"
    );
    expect(vendorTitle("Golden Hour Photography", "Photographer", "Charlotte, NC", "Knotly")).toBe(
      "Golden Hour Photography | Wedding Photographer in Charlotte, NC"
    );
  });
  it("always leads with who, what, where and price, then the bio's opening", () => {
    const d = vendorDescription({
      bio: "Candid, documentary photos with a warm film look. Lots of golden-hour portraits.",
      name: "Golden Hour",
      label: "Photographer",
      place: "Charlotte, NC",
      fromPrice: 2600,
      photoCount: 9,
      site: "Knotly",
    });
    expect(d).toBe("Golden Hour: wedding photographer in Charlotte, NC. Packages from $2,600, 9 photos. Candid, documentary photos with a warm film look.");
    expect(d.length).toBeLessThanOrEqual(155);
  });
  it("cuts a long result at a word boundary", () => {
    const d = vendorDescription({ bio: "word ".repeat(80), name: "G", label: "Photographer", place: "Charlotte, NC", site: "Knotly" });
    expect(d.length).toBeLessThanOrEqual(155);
    expect(d.endsWith("…")).toBe(true);
  });
  it("says where to see more when there's no bio", () => {
    expect(vendorDescription({ bio: null, name: "Golden Hour", label: "DJ", place: "Raleigh, NC", site: "Knotly" })).toBe(
      "Golden Hour: wedding DJ in Raleigh, NC. See packages, photos and reviews on Knotly."
    );
  });
});

describe("bioOpening", () => {
  it("skips an opening line that only repeats the city", () => {
    const bio = "Wedding Photographers in Charlotte, NC - Premier Photography & Videography Services\nCapturing timeless moments with elegance & emotion. Every wedding is unique.";
    expect(bioOpening(bio, "Charlotte")).toBe("Capturing timeless moments with elegance & emotion.");
  });
  it("adds a second sentence when the first is very short", () => {
    expect(bioOpening("High-energy DJ and MC. Bilingual announcements and uplighting included.", "Charlotte")).toBe(
      "High-energy DJ and MC. Bilingual announcements and uplighting included."
    );
  });
  it("falls back to the first sentence when every sentence names the city", () => {
    expect(bioOpening("Charlotte's favorite DJ", "Charlotte")).toBe("Charlotte's favorite DJ.");
    expect(bioOpening("  ", "Charlotte")).toBe("");
  });
});

describe("googleProfileUrl", () => {
  it("is Google's documented Maps address for a place ID", () => {
    expect(googleProfileUrl("ChIJabcdefghij", "Big Day Story")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Big+Day+Story&query_place_id=ChIJabcdefghij"
    );
  });
});

describe("page, site and organization nodes", () => {
  const graph = vendorJsonLd({ ...vendor, images: ["https://cdn/a.webp"] })["@graph"] as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  it("ties the profile page to the business, breadcrumbs and site", () => {
    const page = graph.find((n) => n["@type"] === "ProfilePage")!;
    expect(page.mainEntity).toEqual({ "@id": `${vendor.url}#business` });
    expect(page.breadcrumb).toEqual({ "@id": `${vendor.url}#breadcrumbs` });
    expect(page.isPartOf).toEqual({ "@id": "https://knotly.test/#website" });
    expect(page.primaryImageOfPage.url).toBe("https://cdn/a.webp");
  });
  it("offers are services", () => {
    expect(graph[0].makesOffer[0].itemOffered).toMatchObject({ "@type": "Service", serviceType: "Wedding Photographer" });
  });
  it("uses one id for the site and the organization", () => {
    expect(websiteNode("https://knotly.test", "Knotly")).toMatchObject({ "@id": "https://knotly.test/#website", publisher: { "@id": "https://knotly.test/#organization" } });
    expect(organizationNode("https://knotly.test", "Knotly", "https://knotly.test/icon.png")["@id"]).toBe("https://knotly.test/#organization");
  });
  it("ties the organization to its Business Profile and address", () => {
    const org = organizationNode("https://knotly.test", "Knotly", "https://knotly.test/icon.png", {
      sameAs: ["https://www.google.com/search?kgmid=/g/11_0vp7jxr"],
      address: { locality: "Tega Cay", region: "SC", country: "US" },
      areaServed: ["North Carolina", "South Carolina"],
    }) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(org.sameAs).toEqual(["https://www.google.com/search?kgmid=/g/11_0vp7jxr"]);
    expect(org.address).toMatchObject({ "@type": "PostalAddress", addressLocality: "Tega Cay", addressRegion: "SC" });
    expect(org.areaServed).toHaveLength(2);
  });
  it("adds nothing extra by default", () => {
    const org = organizationNode("https://knotly.test", "Knotly", "https://knotly.test/icon.png") as Record<string, unknown>;
    expect(org.sameAs).toBeUndefined();
    expect(org.address).toBeUndefined();
  });
});
