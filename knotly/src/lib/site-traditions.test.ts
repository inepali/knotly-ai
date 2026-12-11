import { describe, expect, it } from "vitest";
import { eventNameKey, mergePack, offeredPacks, packChoiceProblem, type PackSnapshot } from "./site-traditions";
import { defaultSections } from "./wedding-site";

const pickOne = { mode: "pick_one" as const, packs: ["hindu", "sikh", "gujarati"] };
const live = ["hindu", "sikh", "gujarati", "western"];

const pack: PackSnapshot = {
  name: "Hindu wedding",
  items: [
    { kind: "event", item_key: "mehndi", title: "Mehndi", body: "Henna night.", dress_code: "Bright colors", default_visibility: "invited" },
    { kind: "event", item_key: "ceremony", title: "Wedding ceremony", body: "The pheras.", dress_code: null, default_visibility: "everyone" },
    { kind: "explainer", item_key: "saptapadi", title: "Saptapadi", body: "Seven steps.", dress_code: null, default_visibility: "everyone" },
    { kind: "faq", item_key: "shoes", title: "Do I take off my shoes?", body: "Yes, at the mandap.", dress_code: null, default_visibility: "everyone" },
  ],
};

describe("offeredPacks", () => {
  it("offers nothing, the template's live packs, or every live pack", () => {
    expect(offeredPacks({ mode: "none", packs: [] }, live)).toEqual([]);
    expect(offeredPacks(pickOne, ["hindu", "sikh"])).toEqual(["hindu", "sikh"]);
    expect(offeredPacks({ mode: "any", packs: [] }, live)).toEqual(live);
  });
});

describe("packChoiceProblem", () => {
  it("asks for exactly one pack on a pick-one design", () => {
    expect(packChoiceProblem(pickOne, live, [], [])).toMatch(/Pick a tradition/);
    expect(packChoiceProblem(pickOne, live, ["hindu", "sikh"], [])).toMatch(/one tradition/);
    expect(packChoiceProblem(pickOne, live, ["hindu"], [])).toBeNull();
  });
  it("refuses packs the design doesn't offer", () => {
    expect(packChoiceProblem(pickOne, live, ["western"], [])).toMatch(/isn't available/);
    expect(packChoiceProblem({ mode: "none", packs: [] }, live, ["hindu"], [])).toMatch(/doesn't come/);
  });
  it("lets a couple re-add their pick but not switch to a second one", () => {
    expect(packChoiceProblem(pickOne, live, ["hindu"], ["hindu"])).toBeNull();
    expect(packChoiceProblem(pickOne, live, ["sikh"], ["hindu"])).toMatch(/already added/);
  });
});

describe("mergePack", () => {
  it("adds events, explanations and FAQs and switches the sections on", () => {
    const m = mergePack(defaultSections(), "hindu", pack, []);
    expect(m.events.map((e) => [e.tradition_item, e.visibility])).toEqual([
      ["mehndi", "invited"],
      ["ceremony", "everyone"],
    ]);
    expect(m.events[0]).toMatchObject({ name: "Mehndi", description: "Henna night.", dress_code: "Bright colors", tradition_key: "hindu" });
    const trad = m.sections.find((s) => s.type === "traditions");
    const faq = m.sections.find((s) => s.type === "faq");
    expect(trad).toMatchObject({ enabled: true, items: [{ title: "Saptapadi", text: "Seven steps." }] });
    expect(faq?.enabled).toBe(true);
    expect(m.sections.find((s) => s.type === "schedule")?.enabled).toBe(true);
    expect(m.added).toEqual({ events: 2, traditions: 1, faqs: 1 });
  });

  it("only adds what's missing the second time and keeps the couple's edits", () => {
    const first = mergePack(defaultSections(), "hindu", pack, []);
    const edited = first.sections.map((s) =>
      s.type === "traditions" ? { ...s, items: [{ title: "saptapadi ", text: "Our own words." }] } : s
    );
    const again = mergePack(edited, "hindu", pack, [
      { item: "mehndi", name: "Mehndi" },
      { item: "ceremony", name: "Wedding ceremony" },
    ]);
    expect(again.events).toEqual([]);
    expect(again.added).toEqual({ events: 0, traditions: 0, faqs: 0 });
    expect(again.sections.find((s) => s.type === "traditions")).toMatchObject({ items: [{ text: "Our own words." }] });
  });

  it("leaves a turned-off section off when nothing new is added", () => {
    const first = mergePack(defaultSections(), "hindu", pack, []);
    const off = first.sections.map((s) => (s.type === "faq" ? { ...s, enabled: false } : s));
    expect(mergePack(off, "hindu", pack, [
      { item: "mehndi", name: "Mehndi" },
      { item: "ceremony", name: "Wedding ceremony" },
    ]).sections.find((s) => s.type === "faq")?.enabled).toBe(false);
  });
});

describe("no event twice", () => {
  it("matches events by name, ignoring a note in brackets", () => {
    expect(eventNameKey("Wedding ceremony (Vivaah)")).toBe(eventNameKey("wedding ceremony"));
    expect(eventNameKey("Garba and Raas")).not.toBe(eventNameKey("Reception"));
  });

  it("skips another tradition's Mehndi or Reception and ones the couple added by hand", () => {
    const m = mergePack(defaultSections(), "gujarati", pack, [
      { item: "mehndi", name: "Mehndi" }, // from the Hindu pack
      { item: null, name: "Wedding Ceremony" }, // added by the couple
    ]);
    expect(m.events).toEqual([]);
  });
});
