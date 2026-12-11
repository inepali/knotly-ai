import { describe, it, expect } from "vitest";
import { PATTERNS } from "./site-templates";
import { PATTERN_NAMES, patternImage } from "./site-patterns";

const decode = (css: string) => decodeURIComponent(css.slice('url("data:image/svg+xml,'.length, -2));

describe("patternImage", () => {
  it("draws every built-in pattern in the given color", () => {
    for (const key of PATTERNS) {
      const css = patternImage(key, "#8a6a3b", 0.06);
      expect(css, key).toMatch(/^url\("data:image\/svg\+xml,.+"\)$/);
      const svg = decode(css!);
      expect(svg).toContain("#8a6a3b");
      expect(svg).not.toContain("{c}");
      expect(svg).not.toMatch(/<script|on\w+=|href=/i);
      expect(PATTERN_NAMES[key]).toBeTruthy();
    }
  });

  it("refuses unknown patterns and anything that isn't a 6-digit hex color", () => {
    expect(patternImage("zebra", "#000000", 0.05)).toBeNull();
    for (const bad of ["red", "#fff", '#000000"/><script>', "url(x)"]) expect(patternImage("paisley", bad, 0.05)).toBeNull();
  });

  it("keeps opacity between 0.03 and 0.15", () => {
    expect(decode(patternImage("fine_grid", "#000000", 0.9)!)).toContain('opacity="0.15"');
    expect(decode(patternImage("fine_grid", "#000000", 0)!)).toContain('opacity="0.03"');
    expect(decode(patternImage("fine_grid", "#000000", Number.NaN)!)).toContain('opacity="0.06"');
  });
});
