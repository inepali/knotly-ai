import { describe, expect, it } from "vitest";
import { vendorLandingJsonLd } from "./vendor-landing";

describe("vendorLandingJsonLd", () => {
  it("ties the page and its service to the site and organization", () => {
    const g = vendorLandingJsonLd({ base: "https://knotly.test", url: "https://knotly.test/for-vendors", title: "T", description: "D" })[
      "@graph"
    ] as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(g[0]).toMatchObject({ "@type": "WebPage", isPartOf: { "@id": "https://knotly.test/#website" } });
    expect(g[2]).toMatchObject({ "@type": "Service", provider: { "@id": "https://knotly.test/#organization" } });
  });
});
