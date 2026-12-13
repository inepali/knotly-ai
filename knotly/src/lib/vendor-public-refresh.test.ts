import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: {} }));
import { vendorPublicPaths } from "./vendor-public-refresh";

describe("vendorPublicPaths", () => {
  it("lists the vendor page, its listing, its city and the directory", () => {
    expect(vendorPublicPaths({ slug: "golden-hour-3f9a1c", metro_slug: "charlotte-nc", category: "photo_editor", published: true })).toEqual([
      "/wedding-vendors/charlotte-nc/photo-editor/golden-hour-3f9a1c",
      "/wedding-vendors/charlotte-nc/photo-editor",
      "/wedding-vendors/charlotte-nc",
      "/wedding-vendors",
    ]);
  });

  it("skips the vendor page when there's no slug yet", () => {
    expect(vendorPublicPaths({ slug: null, metro_slug: "charlotte-nc", category: "dj", published: false })).toEqual([
      "/wedding-vendors/charlotte-nc/dj",
      "/wedding-vendors/charlotte-nc",
      "/wedding-vendors",
    ]);
  });

  it("has nothing to refresh without a city or category", () => {
    expect(vendorPublicPaths(null)).toEqual([]);
    expect(vendorPublicPaths({ slug: "x", metro_slug: null, category: "dj", published: true })).toEqual([]);
  });
});
