import { describe, it, expect } from "vitest";
import { landingFor } from "./google-landing";

describe("landingFor", () => {
  it("sends couples back to next, others home", () => {
    expect(landingFor("couple", "/join-wedding/abc")).toBe("/join-wedding/abc");
    expect(landingFor("couple", null)).toBe("/client/dashboard/our-wedding");
    expect(landingFor("vendor", "/join-wedding/abc")).toBe("/vendor/dashboard/business");
  });
  it("adds the role notice", () => {
    expect(landingFor("couple", null, true)).toBe("/client/dashboard/our-wedding?notice=role");
  });
});
