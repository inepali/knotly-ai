import { describe, expect, it } from "vitest";
import { redactAnalyticsUrl } from "./analytics-redact";

describe("redactAnalyticsUrl", () => {
  it("hides tokens in private links", () => {
    expect(redactAnalyticsUrl("https://knotly.net/join-wedding/abc123SECRET")).toBe("https://knotly.net/join-wedding/[token]");
    expect(redactAnalyticsUrl("https://knotly.net/review/xyz")).toBe("https://knotly.net/review/[token]");
    expect(redactAnalyticsUrl("https://knotly.net/t/xyz/more")).toBe("https://knotly.net/t/[token]/more");
  });

  it("drops query strings and hashes except campaign tags", () => {
    expect(redactAnalyticsUrl("https://knotly.net/w/emma-and-jake/rsvp?t=SECRET#top")).toBe("https://knotly.net/w/emma-and-jake/rsvp");
    expect(redactAnalyticsUrl("https://knotly.net/?utm_source=instagram&code=abc")).toBe("https://knotly.net/?utm_source=instagram");
  });

  it("leaves ordinary pages alone", () => {
    expect(redactAnalyticsUrl("https://knotly.net/wedding-vendors/charlotte-nc/photographers")).toBe(
      "https://knotly.net/wedding-vendors/charlotte-nc/photographers"
    );
    expect(redactAnalyticsUrl("https://knotly.net/tips")).toBe("https://knotly.net/tips");
  });
});
