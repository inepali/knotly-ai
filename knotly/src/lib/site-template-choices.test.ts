import { describe, it, expect } from "vitest";
import { mockSb } from "./actions/test-utils";
import { loadTemplateChoices } from "./site-template-choices";
import { legacyDesign } from "./site-templates";

const A = "3f2b1c4d-0000-4000-8000-0000000000a1";
const B = "3f2b1c4d-0000-4000-8000-0000000000b1";
const OLD = "3f2b1c4d-0000-4000-8000-0000000000c1";

const snap = (name: string, over: Record<string, unknown> = {}) => ({
  name,
  description: `${name} description`,
  tags: ["Tag"],
  design: legacyDesign("garden"),
  starter_sections: [{ type: "hero", enabled: true, subtitle: `Welcome to ${name}` }, { type: "story", enabled: false, text: "" }],
  traditions: { mode: "none", packs: [] },
  preview_path: null,
  ...over,
});

describe("loadTemplateChoices", () => {
  it("lists published templates from their published snapshot, not the draft", async () => {
    const { sb } = mockSb({
      site_templates: { data: [{ id: A, key: "gathbandhan", published_version: 2 }, { id: B, key: "two_strands", published_version: 1 }] },
      site_template_versions: {
        data: [
          { template_id: A, version: 1, snapshot: snap("Gathbandhan old") },
          { template_id: A, version: 2, snapshot: snap("Gathbandhan") },
          { template_id: B, version: 1, snapshot: snap("Two Strands") },
        ],
      },
    });
    const list = await loadTemplateChoices(sb, null, null);
    expect(list.map((t) => t.name)).toEqual(["Gathbandhan", "Two Strands"]);
    expect(list[0]).toMatchObject({ key: "gathbandhan", archived: false, defaultPalette: "default" });
    expect(list[0].starterSections[0]).toMatchObject({ type: "hero", subtitle: "Welcome to Gathbandhan" });
  });

  it("puts the couple's love story into the starter story", async () => {
    const { sb } = mockSb({
      site_templates: { data: [{ id: A, key: "gathbandhan", published_version: 1 }] },
      site_template_versions: { data: [{ template_id: A, version: 1, snapshot: snap("Gathbandhan") }] },
    });
    const [t] = await loadTemplateChoices(sb, null, "We met at a Diwali party.");
    expect(t.starterSections.find((s) => s.type === "story")).toMatchObject({ enabled: true, text: "We met at a Diwali party." });
  });

  it("adds the site's archived template so the couple can keep it", async () => {
    const { sb } = mockSb({
      site_templates: { data: [{ id: A, key: "gathbandhan", published_version: 1 }] },
      site_template_versions: { data: [{ template_id: A, version: 1, snapshot: snap("Gathbandhan") }, { template_id: OLD, version: 3, snapshot: snap("Retired") }] },
    });
    const list = await loadTemplateChoices(sb, OLD, null);
    expect(list.at(-1)).toMatchObject({ id: OLD, name: "Retired", archived: true });
  });
});
