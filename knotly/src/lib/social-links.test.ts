import { describe, expect, it } from "vitest";
import { cleanLink, detectPlatform, parseLink, platformLabel } from "./social-links";

describe("parseLink", () => {
  it("accepts a bare domain and upgrades http", () => {
    expect(parseLink("instagram.com/inkivory")?.href).toBe("https://instagram.com/inkivory");
    expect(parseLink("http://www.facebook.com/inkivory")?.protocol).toBe("https:");
  });
  it("rejects junk, private hosts and credentials", () => {
    for (const bad of ["", "not a url", "localhost/x", "192.168.1.5/x", "https://user:pw@instagram.com/x", "ftp://x.com", "javascript:alert(1)"])
      expect(parseLink(bad)).toBeNull();
  });
});

describe("detectPlatform", () => {
  it("knows the wedding and social sites, including subdomains", () => {
    expect(detectPlatform(new URL("https://www.instagram.com/x"))).toBe("instagram");
    expect(detectPlatform(new URL("https://m.facebook.com/x"))).toBe("facebook");
    expect(detectPlatform(new URL("https://youtu.be/abc"))).toBe("youtube");
    expect(detectPlatform(new URL("https://www.theknot.com/marketplace/x"))).toBe("theknot");
    expect(detectPlatform(new URL("https://example.com"))).toBe("other");
  });
  it("isn't fooled by look-alike hosts", () => {
    expect(detectPlatform(new URL("https://instagram.com.evil.io/x"))).toBe("other");
    expect(detectPlatform(new URL("https://notinstagram.com/x"))).toBe("other");
  });
});

describe("cleanLink", () => {
  it("detects the platform, drops tracking and keeps the handle", () => {
    expect(cleanLink("https://www.instagram.com/ink.ivory/?igsh=abc#top")).toEqual({
      platform: "instagram",
      url: "https://www.instagram.com/ink.ivory",
      handle: "@ink.ivory",
    });
    expect(cleanLink("tiktok.com/@inkivory")).toMatchObject({ platform: "tiktok", handle: "@inkivory" });
  });
  it("refuses a link that doesn't match the chosen platform", () => {
    expect(cleanLink("https://facebook.com/x", "instagram")).toEqual({ error: "That isn't an Instagram address." });
  });
  it("uses 'a' before consonants", () => {
    expect(cleanLink("https://instagram.com/x", "tiktok")).toEqual({ error: "That isn't a TikTok address." });
  });
  it("files a known site picked as Other under its platform", () => {
    expect(cleanLink("https://www.yelp.com/biz/x", "other")).toMatchObject({ platform: "yelp" });
  });
  it("sends Google to the place search", () => {
    expect(cleanLink("https://g.page/x", "google")).toHaveProperty("error");
  });
  it("labels platforms", () => {
    expect(platformLabel("theknot")).toBe("The Knot");
    expect(platformLabel("nope")).toBe("Other");
  });
});
