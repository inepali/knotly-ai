import { describe, it, expect } from "vitest";
import { homeFor, SignupRole } from "./auth";

describe("homeFor", () => {
  it("sends each role to its dashboard and everyone else to the home page", () => {
    expect(homeFor("couple")).toBe("/client/dashboard/our-wedding");
    expect(homeFor("vendor")).toBe("/vendor/dashboard/business");
    expect(homeFor("admin")).toBe("/admin");
    for (const r of [null, undefined, "weird"]) expect(homeFor(r)).toBe("/");
  });
});

describe("SignupRole", () => {
  it("never lets someone self-assign admin", () => {
    expect(SignupRole.safeParse("admin").success).toBe(false);
    expect(SignupRole.safeParse("vendor").success).toBe(true);
  });
});
