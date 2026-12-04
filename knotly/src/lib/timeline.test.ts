import { describe, expect, it } from "vitest";
import { endTime, formatRange, formatTime, fromMinutes, overlapping, shiftFrom, sortItems, templateItems, toMinutes, updatedLabel } from "./timeline";

describe("times", () => {
  it("parses and formats", () => {
    expect(toMinutes("15:30")).toBe(930);
    expect(toMinutes("15:30:00")).toBe(930);
    expect(toMinutes("25:00")).toBeNull();
    expect(toMinutes("3pm")).toBeNull();
    expect(fromMinutes(930)).toBe("15:30");
    expect(fromMinutes(-30)).toBe("23:30");
    expect(fromMinutes(24 * 60 + 15)).toBe("00:15");
    expect(formatTime("00:05")).toBe("12:05 AM");
    expect(formatTime("12:00")).toBe("12:00 PM");
    expect(formatTime("16:45:00")).toBe("4:45 PM");
  });
  it("end time and range", () => {
    expect(endTime({ starts_at: "16:00", duration_min: 30 })).toBe("16:30");
    expect(endTime({ starts_at: "16:00", duration_min: null })).toBeNull();
    expect(formatRange({ starts_at: "16:00", duration_min: 30 })).toBe("4:00 PM – 4:30 PM");
  });
});

describe("template", () => {
  it("builds the day around the ceremony", () => {
    const t = templateItems("16:00", "Grace Chapel");
    const ceremony = t.find((i) => i.title === "Ceremony")!;
    expect(ceremony.starts_at).toBe("16:00");
    expect(ceremony.location).toBe("Grace Chapel");
    expect(t[0]).toMatchObject({ title: "Hair & makeup", starts_at: "11:00", visibility: "party" });
    expect(t.find((i) => i.title.startsWith("Photographer"))!.duration_min).toBeNull();
  });
  it("needs a valid time", () => expect(templateItems("soon", null)).toEqual([]));
});

describe("shiftFrom", () => {
  const items = [
    { id: "a", starts_at: "15:00" },
    { id: "b", starts_at: "16:00" },
    { id: "c", starts_at: "17:00:00" },
  ];
  it("moves only later items", () => {
    expect(shiftFrom(items, "16:00", 15)).toEqual([
      { id: "b", starts_at: "16:15" },
      { id: "c", starts_at: "17:15" },
    ]);
  });
  it("skips the edited item and zero shifts", () => {
    expect(shiftFrom(items, "16:00", -10, "b")).toEqual([{ id: "c", starts_at: "16:50" }]);
    expect(shiftFrom(items, "16:00", 0)).toEqual([]);
  });
});

describe("overlapping / sort", () => {
  it("flags overlapping ranges only", () => {
    const o = overlapping([
      { id: "a", starts_at: "16:00", duration_min: 60 },
      { id: "b", starts_at: "16:30", duration_min: 30 },
      { id: "c", starts_at: "17:00", duration_min: 30 },
      { id: "d", starts_at: "16:10", duration_min: null },
    ]);
    expect([...o].sort()).toEqual(["a", "b"]);
  });
  it("sorts by time then sort", () => {
    const s = sortItems([
      { starts_at: "17:00", sort: 0, id: "x" },
      { starts_at: "16:00", sort: 2, id: "y" },
      { starts_at: "16:00", sort: 1, id: "z" },
    ]);
    expect(s.map((i) => i.id)).toEqual(["z", "y", "x"]);
  });
});

describe("updatedLabel", () => {
  const now = new Date("2026-12-03T20:00:00Z");
  it("is relative, then a date", () => {
    expect(updatedLabel("2026-12-03T19:55:00Z", now)).toBe("Updated 5 min ago");
    expect(updatedLabel("2026-12-03T17:00:00Z", now)).toBe("Updated 3 h ago");
    expect(updatedLabel(null, now)).toBeNull();
  });
});
