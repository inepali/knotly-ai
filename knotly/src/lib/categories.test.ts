import { describe, it, expect } from "vitest";
import { categoryCountName } from "./categories";

describe("categoryCountName", () => {
  it("reads naturally after a count", () => {
    expect(categoryCountName("photographer", 1)).toBe("Photographer");
    expect(categoryCountName("photographer", 3)).toBe("Photographers");
    expect(categoryCountName("dj", 2)).toBe("DJs");
    expect(categoryCountName("wedding_planner", 5)).toBe("Wedding Planners");
    expect(categoryCountName("mc", 2)).toBe("Masters of Ceremonies");
    expect(categoryCountName("transportation", 1)).toBe("Transportation provider");
  });
});
