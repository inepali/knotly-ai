import { describe, expect, it } from "vitest";
import {
  applyFilter,
  CORE_GROUPS,
  fillNames,
  forMedia,
  groupLabel,
  groupShots,
  groupsInUse,
  PACKS,
  packRows,
  partnerFirstNames,
  starterRows,
  suggestedPacks,
  summary,
} from "./shot-list";

describe("partner names", () => {
  it("splits common forms into first names", () => {
    expect(partnerFirstNames("Alex & Sam")).toEqual(["Alex", "Sam"]);
    expect(partnerFirstNames("Alex Rivera and Sam Lee")).toEqual(["Alex", "Sam"]);
    expect(partnerFirstNames("Priya + Dev")).toEqual(["Priya", "Dev"]);
  });
  it("falls back to Partner 1 / 2", () => {
    expect(partnerFirstNames(null)).toEqual(["Partner 1", "Partner 2"]);
    expect(partnerFirstNames("Alex")).toEqual(["Alex", "Partner 2"]);
  });
  it("fills {A} and {B}", () => {
    expect(fillNames("{A} with {B}'s family", ["Alex", "Sam"])).toBe("Alex with Sam's family");
  });
});

describe("starter list", () => {
  const rows = starterRows(["Alex", "Sam"]);
  it("uses names, never bride/groom wording", () => {
    expect(rows.some((r) => r.description === "Alex getting hair and makeup done")).toBe(true);
    expect(rows.every((r) => !/\{A\}|\{B\}|bride|groom/i.test(r.description))).toBe(true);
  });
  it("has unique template keys and covers every core group", () => {
    expect(new Set(rows.map((r) => r.template_key)).size).toBe(rows.length);
    for (const g of CORE_GROUPS) expect(rows.some((r) => r.group_key === g.key)).toBe(true);
  });
  it("tags details as photo-only and defaults the rest to both", () => {
    expect(rows.find((r) => r.template_key === "core:rings_closeup")?.media).toBe("photo");
    expect(rows.find((r) => r.template_key === "core:first_dance")?.media).toBe("both");
  });
});

describe("cultural packs", () => {
  it("every pack's rows are keyed to the pack and have unique keys across packs", () => {
    const all = PACKS.flatMap((p) => packRows(p.key, ["Alex", "Sam"]));
    expect(new Set(all.map((r) => r.template_key)).size).toBe(all.length);
    for (const p of PACKS) expect(packRows(p.key, ["A", "B"]).every((r) => r.pack_key === p.key)).toBe(true);
  });
  it("group keys never clash with core groups or each other", () => {
    const keys = [...CORE_GROUPS.map((g) => g.key), ...PACKS.flatMap((p) => p.groups.map((g) => g.key))];
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^[a-z][a-z0-9_]{1,39}$/);
  });
  it("unknown pack gives no rows", () => {
    expect(packRows("nope", ["A", "B"])).toEqual([]);
  });
  it("suggests packs from website traditions", () => {
    expect(suggestedPacks(["hindu"])).toEqual(["south_asian"]);
    expect(suggestedPacks(["western", "chinese"]).sort()).toEqual(["chinese", "christian"]);
    expect(suggestedPacks([])).toEqual([]);
  });
});

describe("groups", () => {
  it("hides First Look unless on, and places pack groups in day order", () => {
    expect(groupsInUse({ firstLook: false, packs: [] }).map((g) => g.key)).not.toContain("first_look");
    const keys = groupsInUse({ firstLook: true, packs: ["south_asian"] }).map((g) => g.key);
    expect(keys.indexOf("haldi")).toBeLessThan(keys.indexOf("getting_ready"));
    expect(keys.indexOf("baraat")).toBeLessThan(keys.indexOf("ceremony"));
    expect(keys.indexOf("vidaai")).toBeGreaterThan(keys.indexOf("details"));
    expect(keys).toContain("first_look");
  });
  it("labels any group", () => {
    expect(groupLabel("family_formals")).toBe("Family Formals");
    expect(groupLabel("tea_ceremony")).toBe("Tea ceremony");
  });
  it("groups shots, drops hidden ones and groups not in use", () => {
    const groups = groupsInUse({ firstLook: false, packs: [] });
    const shots = [
      { id: "1", group_key: "ceremony", sort: 20, hidden: false },
      { id: "2", group_key: "ceremony", sort: 10, hidden: false },
      { id: "3", group_key: "ceremony", sort: 5, hidden: true },
      { id: "4", group_key: "haldi", sort: 1, hidden: false },
      { id: "5", group_key: "first_look", sort: 1, hidden: false },
    ];
    const out = groupShots(shots, groups);
    expect(out.map((x) => x.group.key)).toEqual(["ceremony"]);
    expect(out[0].shots.map((s) => s.id)).toEqual(["2", "1"]);
  });
});

describe("filters and vendor part", () => {
  const shots = [
    { priority: "must" as const, media: "photo" as const, people: [] },
    { priority: "nice" as const, media: "video" as const, people: ["Grandma"] },
    { priority: "important" as const, media: "both" as const, people: [] },
  ];
  it("filters", () => {
    expect(applyFilter(shots, "all")).toHaveLength(3);
    expect(applyFilter(shots, "must")).toHaveLength(1);
    expect(applyFilter(shots, "photo")).toHaveLength(2);
    expect(applyFilter(shots, "video")).toHaveLength(2);
    expect(applyFilter(shots, "people")).toHaveLength(1);
  });
  it("a photographer sees Photo and Both; no viewer sees all", () => {
    expect(shots.filter((s) => forMedia(s, "photo"))).toHaveLength(2);
    expect(shots.filter((s) => forMedia(s, "video"))).toHaveLength(2);
    expect(shots.filter((s) => forMedia(s, null))).toHaveLength(3);
  });
  it("summarizes", () => {
    expect(summary(shots)).toBe("3 shots · 1 must-have");
    expect(summary([{ priority: "nice" }])).toBe("1 shot · 0 must-have");
  });
});
