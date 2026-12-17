import { describe, expect, it } from "vitest";
import { vendorLandingJsonLd, vendorLandingUrl } from "./vendor-landing";

describe("vendorLandingJsonLd", () => {
  it("ties the page and its service to the site and organization", () => {
    const g = vendorLandingJsonLd({ base: "https://knotly.test", url: "https://knotly.test/for-vendors", title: "T", description: "D" })[
      "@graph"
    ] as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(g[0]).toMatchObject({ "@type": "WebPage", isPartOf: { "@id": "https://knotly.test/#website" } });
    expect(g[2]).toMatchObject({ "@type": "Service", provider: { "@id": "https://knotly.test/#organization" } });
  });
});

describe("vendorLandingUrl", () => {
  it("is the home page before public release, so / and /for-vendors share one canonical URL", () => {
    expect(vendorLandingUrl("https://knotly.test", {})).toBe("https://knotly.test");
    expect(vendorLandingUrl("https://knotly.test", { PUBLIC_RELEASE: "false" })).toBe("https://knotly.test");
  });
  it("is /for-vendors after public release", () => {
    expect(vendorLandingUrl("https://knotly.test", { PUBLIC_RELEASE: "true" })).toBe("https://knotly.test/for-vendors");
  });
  it("drops the second breadcrumb when the page is the home page", () => {
    const g = vendorLandingJsonLd({ base: "https://knotly.test", url: "https://knotly.test", title: "T", description: "D" })[
      "@graph"
    ] as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(g[1].itemListElement).toHaveLength(1);
  });
});
