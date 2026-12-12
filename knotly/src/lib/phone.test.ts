import { describe, expect, it } from "vitest";
import { dialable, formatPhone } from "./phone";

describe("formatPhone", () => {
  it("formats US numbers", () => expect(formatPhone("+17045550100")).toBe("(704) 555-0100"));
  it("leaves other numbers as stored", () => expect(formatPhone("+447911123456")).toBe("+447911123456"));
  it("handles empty", () => expect(formatPhone(null)).toBe(""));
  it("builds dialable strings", () => expect(dialable("(704) 555-0100")).toBe("7045550100"));
});
