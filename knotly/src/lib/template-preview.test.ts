import { describe, it, expect } from "vitest";
import { legacyDesign, resolveLook } from "./site-templates";
import { sampleSite, samplePhotoSrc } from "./template-preview";
import { visibleSections } from "./wedding-site";

const look = resolveLook(legacyDesign("garden"), null, "garden");

describe("template preview sample", () => {
  it("draws sample photos and leaves real paths alone", () => {
    expect(samplePhotoSrc("sample/dusk.svg")).toMatch(/^data:image\/svg\+xml,/);
    expect(samplePhotoSrc("abc/123.webp")).toBeNull();
  });

  it("shows every section with sample content", () => {
    const s = sampleSite(look);
    expect(s.look).toBe(look);
    const shown = visibleSections(s.sections, { owned: s.owned, hasEvents: s.events.length > 0, hasPhotos: true }).map((x) => x.type);
    expect(shown).toEqual(expect.arrayContaining(["hero", "story", "schedule", "travel", "party", "faq", "gallery", "rsvp", "photos"]));
    for (const p of s.photos) expect(samplePhotoSrc(p.path)).not.toBeNull();
  });

  it("follows the template's starter sections: order, on/off and their own text", () => {
    const starter = sampleSite(look).sections.map((x) => (x.type === "faq" ? { ...x, enabled: false } : x)).reverse();
    const withText = starter.map((x) => (x.type === "story" ? { ...x, text: "Our own story" } : x));
    const s = sampleSite(look, withText);
    expect(s.sections.map((x) => x.type)).toEqual(withText.map((x) => x.type));
    expect(s.sections.find((x) => x.type === "faq")?.enabled).toBe(false);
    expect(s.sections.find((x) => x.type === "story")).toMatchObject({ text: "Our own story" });
  });
});
