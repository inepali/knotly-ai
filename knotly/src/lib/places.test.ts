import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { cityLabel, isPlaceId, parseDetails, parseRating, parseSuggestions } from "./places";

describe("places parsing", () => {
  it("keeps up to five suggestions with a valid place id", () => {
    const s = parseSuggestions({
      suggestions: [
        { placePrediction: { placeId: "ChIJgrove12345", structuredFormat: { mainText: { text: "Grove Park Inn" }, secondaryText: { text: "Asheville, NC, USA" } } } },
        { placePrediction: { placeId: "bad id!", text: { text: "Nope" } } },
        { placePrediction: { placeId: "ChIJcity123456", text: { text: "Boone, NC, USA" } } },
      ],
    });
    expect(s).toEqual([
      { placeId: "ChIJgrove12345", main: "Grove Park Inn", secondary: "Asheville, NC, USA" },
      { placeId: "ChIJcity123456", main: "Boone, NC, USA", secondary: null },
    ]);
  });

  it("reads a venue and a city", () => {
    expect(
      parseDetails(
        {
          id: "ChIJgrove12345",
          displayName: { text: "The Omni Grove Park Inn" },
          formattedAddress: "290 Macon Ave, Asheville, NC 28804, USA",
          shortFormattedAddress: "290 Macon Ave, Asheville",
          location: { latitude: 35.62, longitude: -82.54 },
          types: ["lodging"],
        },
        "venue"
      )
    ).toEqual({
      placeId: "ChIJgrove12345",
      name: "The Omni Grove Park Inn",
      address: "290 Macon Ave, Asheville, NC 28804, USA",
      label: "The Omni Grove Park Inn, 290 Macon Ave, Asheville",
      lat: 35.62,
      lng: -82.54,
    });
    expect(
      parseDetails(
        { id: "ChIJclt1234567", displayName: { text: "Charlotte" }, formattedAddress: "Charlotte, NC, USA", location: { latitude: 35.23, longitude: -80.84 }, types: ["locality"] },
        "city"
      )?.label
    ).toBe("Charlotte, NC");
  });

  it("refuses places without a usable location", () => {
    expect(parseDetails({ id: "ChIJx12345678", displayName: { text: "X" } }, "venue")).toBeNull();
    expect(parseDetails({ id: "ChIJx12345678", displayName: { text: "X" }, location: { latitude: 120, longitude: 0 } }, "venue")).toBeNull();
  });

  it("labels US cities and validates ids", () => {
    expect(cityLabel("Charlotte, NC 28202, USA")).toBe("Charlotte, NC");
    expect(cityLabel("Paris, France")).toBeNull();
    expect(isPlaceId("ChIJ_abc-123")).toBe(true);
    expect(isPlaceId("../../etc")).toBe(false);
  });
});

describe("parseRating", () => {
  it("keeps a real rating, rounded to one decimal", () => {
    expect(parseRating({ rating: 4.86, userRatingCount: 132 })).toEqual({ rating: 4.9, count: 132 });
  });
  it("is null when unrated or malformed", () => {
    expect(parseRating({})).toBeNull();
    expect(parseRating({ rating: 4.5, userRatingCount: 0 })).toBeNull();
    expect(parseRating({ rating: 7, userRatingCount: 3 })).toBeNull();
  });
});
