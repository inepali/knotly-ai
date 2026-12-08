import { describe, it, expect } from "vitest";
import { effectiveStatus, saveVenueDetails } from "./venue";
import { mockSb } from "./test-utils";

const withVenue = { couple_projects: { data: { id: "p1", venue: "Crystal Ballroom" } } };
const noVenue = { couple_projects: { data: { id: "p1", venue: null, area_label: "Asheville, NC" } } };
const PLACE = "ChIJceremony123";

describe("effectiveStatus", () => {
  it("follows the venue on couple_projects", () => {
    expect(effectiveStatus("booked", false)).toBe("not_booked");
    expect(effectiveStatus("not_booked", true)).toBe("considering");
    expect(effectiveStatus(null, true)).toBe("considering");
    expect(effectiveStatus("booked", true)).toBe("booked");
  });
});

describe("saveVenueDetails", () => {
  it("needs a saved wedding", async () => {
    const r = await saveVenueDetails(mockSb({ couple_projects: { data: null } }).sb, "u1", { status: "booked" });
    expect(r.ok).toBe(false);
  });

  it("rejects a deposit over the total", async () => {
    const r = await saveVenueDetails(mockSb(withVenue).sb, "u1", { status: "booked", totalUsd: 1000, depositUsd: 2000 });
    expect(r).toEqual({ ok: false, error: "depositUsd: The deposit can't be more than the total cost." });
  });

  it("saves details, clears empty text and drops the rain plan indoors", async () => {
    const { sb, called } = mockSb({ ...withVenue, couple_venue_details: { data: { status: "considering" } }, project_needs: { data: [] } });
    const r = await saveVenueDetails(sb, "u1", {
      status: "considering",
      contactName: "  Dana ",
      contactEmail: "",
      totalUsd: 12000,
      depositUsd: 3000,
      balanceDueOn: "",
      setting: "indoor",
      rainPlan: "Tent",
      accessTime: "14:00",
      rules: { outside_catering: true, outside_alcohol: null },
      guestDirections: " Main entrance on Garden Lane ",
      guestParking: "",
      notes: "",
    });
    expect(r.ok).toBe(true);
    const row = called("couple_venue_details", "upsert")[0].args[0] as Record<string, unknown>;
    expect(row).toMatchObject({
      project_id: "p1",
      status: "considering",
      contact_name: "Dana",
      contact_email: null,
      total_usd: 12000,
      deposit_usd: 3000,
      balance_due_on: null,
      rain_plan: null,
      access_time: "14:00",
      rules: { outside_catering: true },
      ceremony_name: null,
      guest_directions: "Main entrance on Garden Lane",
      guest_parking: null,
      guest_accessibility: null,
      notes: null,
    });
    expect(called("project_needs", "update")).toHaveLength(0);
  });

  it("without a venue, the status is saved as not booked", async () => {
    const { sb, called } = mockSb({ ...noVenue, couple_venue_details: { data: {} } });
    await saveVenueDetails(sb, "u1", { status: "booked" });
    expect(called("couple_venue_details", "upsert")[0].args[0]).toMatchObject({ status: "not_booked" });
  });

  it("booked marks the venue need booked (which ticks the checklist)", async () => {
    const { sb, called } = mockSb({ ...withVenue, couple_venue_details: { data: {} }, project_needs: { data: [{ category: "venue" }] } });
    const r = await saveVenueDetails(sb, "u1", { status: "booked" });
    expect(r.ok && r.data.needBooked).toBe(true);
    expect(called("project_needs", "update")[0].args[0]).toEqual({ status: "booked" });
    expect(called("project_needs", "eq").map((c) => c.args)).toEqual([
      ["project_id", "p1"],
      ["category", "venue"],
    ]);
  });

  it("looks the ceremony place up on the server", async () => {
    const { sb, called } = mockSb({ ...withVenue, couple_venue_details: [{ data: null }, { data: {} }], project_needs: { data: [] } });
    const lookupPlace = async (placeId: string) => ({ placeId, name: "St. Mary's", address: "1 Main St", label: "St. Mary's", lat: 1, lng: 2 });
    const r = await saveVenueDetails(sb, "u1", { status: "considering", ceremonyElsewhere: true, ceremonyName: "typed", ceremonyPlaceId: PLACE }, { lookupPlace });
    expect(r.ok).toBe(true);
    expect(called("couple_venue_details", "upsert")[0].args[0]).toMatchObject({
      ceremony_place_id: PLACE,
      ceremony_name: "St. Mary's",
      ceremony_address: "1 Main St",
    });
  });

  it("clears the ceremony when it's at the venue", async () => {
    const { sb, called } = mockSb({ ...withVenue, couple_venue_details: { data: {} } });
    await saveVenueDetails(sb, "u1", { status: "considering", ceremonyElsewhere: false, ceremonyName: "Old chapel" });
    expect(called("couple_venue_details", "upsert")[0].args[0]).toMatchObject({ ceremony_place_id: null, ceremony_name: null });
  });
});
