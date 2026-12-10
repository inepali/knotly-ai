import { describe, it, expect } from "vitest";
import { leadFeeText, usd } from "./lead-fee";

describe("money text", () => {
  it("formats cents", () => {
    expect(usd(199)).toBe("$1.99");
    expect(usd(2000)).toBe("$20");
  });
  it("names the lead fee only when it's known", () => {
    expect(leadFeeText(199)).toBe("the $1.99 lead fee");
    expect(leadFeeText(null)).toBe("the lead fee");
  });
});
