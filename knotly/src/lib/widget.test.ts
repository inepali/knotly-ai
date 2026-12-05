import { describe, it, expect } from "vitest";
import { embedSnippet, frameAncestors, isWidgetKey, newWidgetKey, normalizeDomain, originAllowed } from "./widget";

describe("widget helpers", () => {
  it("makes valid keys", () => {
    const k = newWidgetKey();
    expect(isWidgetKey(k)).toBe(true);
    expect(k).not.toBe(newWidgetKey());
  });

  it("normalizes what vendors type", () => {
    expect(normalizeDomain("https://www.Smith-Photo.com/about")).toBe("smith-photo.com");
    expect(normalizeDomain("blog.smithphoto.co.uk")).toBe("blog.smithphoto.co.uk");
    expect(normalizeDomain("localhost")).toBeNull();
    expect(normalizeDomain("not a domain")).toBeNull();
    expect(normalizeDomain("")).toBeNull();
  });

  it("matches origins and subdomains only", () => {
    expect(originAllowed("https://www.smithphoto.com", ["smithphoto.com"])).toBe("smithphoto.com");
    expect(originAllowed("https://book.smithphoto.com", ["smithphoto.com"])).toBe("book.smithphoto.com");
    expect(originAllowed("https://evilsmithphoto.com", ["smithphoto.com"])).toBeNull();
    expect(originAllowed("https://smithphoto.com.evil.io", ["smithphoto.com"])).toBeNull();
    expect(originAllowed(null, ["smithphoto.com"])).toBeNull();
  });

  it("builds frame-ancestors", () => {
    expect(frameAncestors([])).toBe("'none'");
    expect(frameAncestors(["a.com"])).toBe("https://a.com https://*.a.com");
  });

  it("builds the snippet", () => {
    expect(embedSnippet("https://knotly.net", "vw_x")).toBe(
      '<script src="https://www.knotly.net/widget.js" data-knotly-key="vw_x" async></script>'
    );
    expect(embedSnippet("https://preview.vercel.app", "vw_x")).toContain('src="https://preview.vercel.app/widget.js"');
  });
});
