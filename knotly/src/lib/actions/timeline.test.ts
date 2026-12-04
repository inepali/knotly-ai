import { describe, expect, it } from "vitest";
import { applyTimelineTemplate, saveTimelineContact, saveTimelineItem } from "./timeline";
import { mockSb, UUID } from "./test-utils";

const project = { couple_projects: { data: { id: "p1", venue: "Grace Chapel", timeline_share_token: "tok" } } };
const C1 = "423e4567-e89b-42d3-a456-426614174000";

describe("saveTimelineItem", () => {
  it("needs the add-on", async () => {
    const r = await saveTimelineItem(mockSb(project, { data: false }).sb, "u1", { starts_at: "16:00", title: "Ceremony" });
    expect(r).toEqual({ ok: false, error: "Unlock the Wedding-Day Timeline first." });
  });

  it("validates the time and title", async () => {
    const { sb } = mockSb(project, { data: true });
    expect((await saveTimelineItem(sb, "u1", { starts_at: "4pm", title: "Ceremony" })).ok).toBe(false);
    expect((await saveTimelineItem(sb, "u1", { starts_at: "16:00", title: " " })).ok).toBe(false);
  });

  it("adds an item and assigns vendors", async () => {
    const { sb, called } = mockSb({ ...project, timeline_events: { data: { id: UUID } }, timeline_event_contacts: {} }, { data: true });
    const r = await saveTimelineItem(sb, "u1", { starts_at: "16:00", duration_min: 30, title: "Ceremony", contact_ids: [C1, C1] });
    expect(r).toEqual({ ok: true, data: { id: UUID, shifted: 0 } });
    expect(called("timeline_events", "insert")[0].args[0]).toMatchObject({ project_id: "p1", starts_at: "16:00", visibility: "everyone" });
    expect(called("timeline_event_contacts", "insert")[0].args[0]).toEqual([{ event_id: UUID, contact_id: C1 }]);
  });

  it("shifts later items when the start time moves", async () => {
    const { sb, called } = mockSb(
      {
        ...project,
        timeline_events: [
          { data: { starts_at: "16:00:00" } }, // before
          {}, // update this item
          { data: [{ id: UUID, starts_at: "16:30:00" }, { id: "b", starts_at: "17:00:00" }, { id: "a", starts_at: "15:00:00" }] },
          {},
        ],
        timeline_event_contacts: {},
      },
      { data: true }
    );
    const r = await saveTimelineItem(sb, "u1", { id: UUID, starts_at: "16:30", title: "Ceremony", shift_following: true });
    expect(r).toEqual({ ok: true, data: { id: UUID, shifted: 1 } });
    const updates = called("timeline_events", "update").map((c) => c.args[0]);
    expect(updates).toContainEqual({ starts_at: "17:30" });
    expect(updates).not.toContainEqual({ starts_at: "15:30" });
  });
});

describe("applyTimelineTemplate", () => {
  it("won't overwrite an existing timeline", async () => {
    const { sb } = mockSb({ ...project, timeline_events: { count: 3 } }, { data: true });
    expect(await applyTimelineTemplate(sb, "u1", { ceremony: "16:00" })).toEqual({ ok: false, error: "Your timeline already has items. Add to it instead." });
  });

  it("fills an empty timeline around the ceremony", async () => {
    const { sb, called } = mockSb({ ...project, timeline_events: { count: 0 } }, { data: true });
    const r = await applyTimelineTemplate(sb, "u1", { ceremony: "16:00" });
    expect(r.ok).toBe(true);
    const rows = called("timeline_events", "insert")[0].args[0] as { title: string; starts_at: string; location: string | null }[];
    expect(rows.find((x) => x.title === "Ceremony")).toMatchObject({ starts_at: "16:00", location: "Grace Chapel" });
  });
});

describe("saveTimelineContact", () => {
  it("checks the email", async () => {
    const r = await saveTimelineContact(mockSb(project, { data: true }).sb, "u1", { name: "Grace Chapel", email: "nope" });
    expect(r).toEqual({ ok: false, error: "email: Check the email address." });
  });

  it("explains a Knotly vendor the couple never messaged", async () => {
    const { sb } = mockSb({ ...project, timeline_contacts: { error: { message: "You can add Knotly vendors you have a conversation with." } } }, { data: true });
    const r = await saveTimelineContact(sb, "u1", { name: "Golden Hour", vendor_id: UUID });
    expect(r).toEqual({ ok: false, error: "You can add Knotly vendors you've messaged." });
  });
});
