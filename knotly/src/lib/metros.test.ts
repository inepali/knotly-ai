import { describe, it, expect } from "vitest";
import { metroChoices, metroLabel, metroSlug, milesBetween, saveMetro, setMetroActive, sortMetros, type CenterPlace } from "./metros";
import { mockSb } from "./actions/test-utils";

const charlotte = {
  slug: "charlotte-nc", name: "Charlotte", state: "NC", lat: 35.2271, lng: -80.8431, label: "Charlotte, NC",
  covers: [], active: true, sort_order: 100, radius_miles: 60, center_place_id: null, updated_at: null,
};
const columbia: CenterPlace = { name: "Columbia", state: "SC", lat: 34.0007, lng: -81.0348, placeId: "ChIJcolumbia_sc_123" };
const atlanta: CenterPlace = { name: "Atlanta", state: "GA", lat: 33.749, lng: -84.388, placeId: "ChIJatlanta_ga_1234" };
const concord: CenterPlace = { name: "Concord", state: "NC", lat: 35.4088, lng: -80.5795, placeId: "ChIJconcord_nc_1234" };

const deps = (center: CenterPlace | null) => ({ lookupCenter: async () => center, launchStates: async () => ["NC", "SC"] });
const input = (over: Record<string, unknown> = {}) => ({
  centerPlaceId: "ChIJcolumbia_sc_123", label: "Columbia, SC", covers: ["Columbia", "Lexington"], radiusMiles: 60, sortOrder: 100, active: true, ...over,
});

describe("metro helpers", () => {
  it("falls back to name, state when there's no label", () => {
    expect(metroLabel({ label: null, name: "Raleigh", state: "NC" })).toBe("Raleigh, NC");
    expect(metroLabel({ label: "Triangle", name: "Raleigh", state: "NC" })).toBe("Triangle");
  });
  it("makes URL slugs", () => {
    expect(metroSlug("Winston-Salem", "NC")).toBe("winston-salem-nc");
    expect(metroSlug("Myrtle Beach", "SC")).toBe("myrtle-beach-sc");
  });
  it("measures miles", () => {
    expect(Math.round(milesBetween(charlotte, columbia))).toBeGreaterThan(80);
    expect(milesBetween(charlotte, concord)).toBeLessThan(25);
  });
  it("offers active metros plus the saved one", () => {
    const all = [charlotte, { ...charlotte, slug: "old", active: false }];
    expect(metroChoices(all, null).map((m) => m.slug)).toEqual(["charlotte-nc"]);
    expect(metroChoices(all, "old").map((m) => m.slug)).toEqual(["charlotte-nc", "old"]);
  });
  it("sorts by sort order, then label", () => {
    const rows = sortMetros([{ sort_order: 100, label: "B" }, { sort_order: 1, label: "Z" }, { sort_order: 100, label: "A" }]);
    expect(rows.map((r) => r.label)).toEqual(["Z", "A", "B"]);
  });
});

describe("saveMetro", () => {
  it("adds a metro with a slug from the center city and logs it", async () => {
    const { sb, called } = mockSb({ metros: [{ data: [charlotte] }, { data: null }] });
    const r = await saveMetro(sb, "a1", input(), deps(columbia));
    expect(r.ok && r.data).toMatchObject({ slug: "columbia-sc", active: true });
    expect(called("metros", "insert")[0].args[0]).toMatchObject({ slug: "columbia-sc", label: "Columbia, SC", state: "SC", lat: columbia.lat });
    expect(called("rpc:admin_log", "rpc")[0].args[0]).toMatchObject({ p_action: "metro_create", p_target_id: "columbia-sc" });
  });

  it("needs a center city when adding", async () => {
    const { sb } = mockSb({ metros: { data: [charlotte] } });
    const r = await saveMetro(sb, "a1", input({ centerPlaceId: null }), deps(null));
    expect(r.ok).toBe(false);
  });

  it("refuses a center within 25 miles of another metro", async () => {
    const { sb, called } = mockSb({ metros: { data: [charlotte] } });
    const r = await saveMetro(sb, "a1", input({ label: "Concord" }), deps(concord));
    expect(!r.ok && r.error).toContain("Too close to Charlotte, NC");
    expect(called("metros", "insert")).toHaveLength(0);
  });

  it("saves a new metro outside the launch area switched off", async () => {
    const { sb, called } = mockSb({ metros: { data: [charlotte] } });
    const r = await saveMetro(sb, "a1", input({ label: "Atlanta, GA" }), deps(atlanta));
    expect(r.ok && r.data).toMatchObject({ slug: "atlanta-ga", active: false, keptOff: true });
    expect(called("metros", "insert")[0].args[0]).toMatchObject({ active: false });
  });

  it("refuses a slug that's taken", async () => {
    const { sb } = mockSb({ metros: { data: [charlotte] } });
    const r = await saveMetro(sb, "a1", input({ slug: "charlotte-nc" }), deps(columbia));
    expect(!r.ok && r.error).toContain("already used");
  });

  it("edits without moving the center or touching the slug", async () => {
    const { sb, called } = mockSb({ metros: { data: [charlotte] } });
    const r = await saveMetro(sb, "a1", input({ existingSlug: "charlotte-nc", centerPlaceId: null, label: "Charlotte Metro, NC/SC", slug: "ignored" }), deps(null));
    expect(r.ok && r.data.slug).toBe("charlotte-nc");
    const patch = called("metros", "update")[0].args[0] as Record<string, unknown>;
    expect(patch).toMatchObject({ label: "Charlotte Metro, NC/SC" });
    expect(patch).not.toHaveProperty("slug");
    expect(patch).not.toHaveProperty("lat");
  });

  it("rejects an empty or long label", async () => {
    const { sb } = mockSb({ metros: { data: [charlotte] } });
    expect((await saveMetro(sb, "a1", input({ label: " " }), deps(columbia))).ok).toBe(false);
    expect((await saveMetro(sb, "a1", input({ label: "x".repeat(41) }), deps(columbia))).ok).toBe(false);
  });
});

describe("setMetroActive", () => {
  it("switches a metro off and logs it", async () => {
    const { sb, called } = mockSb({ metros: { data: { slug: "charlotte-nc", active: true } } });
    const r = await setMetroActive(sb, "a1", { slug: "charlotte-nc", active: false });
    expect(r.ok).toBe(true);
    expect(called("metros", "update")[0].args[0]).toMatchObject({ active: false });
    expect(called("rpc:admin_log", "rpc")[0].args[0]).toMatchObject({ p_action: "metro_deactivate" });
  });

  it("does nothing when already in that state", async () => {
    const { sb, called } = mockSb({ metros: { data: { slug: "charlotte-nc", active: true } } });
    await setMetroActive(sb, "a1", { slug: "charlotte-nc", active: true });
    expect(called("metros", "update")).toHaveLength(0);
  });
});
