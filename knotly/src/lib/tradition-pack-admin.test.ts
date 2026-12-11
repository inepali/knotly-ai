import { describe, it, expect } from "vitest";
import { mockSb } from "./actions/test-utils";
import {
  createPack,
  listPacks,
  moveItem,
  publishPack,
  saveItem,
  sendForReview,
  setPackArchived,
  slugKey,
  type PackItem,
  type PackRow,
} from "./tradition-pack-admin";

const ADMIN = "123e4567-e89b-42d3-a456-426614174000";
const I1 = "3f2b1c4d-0000-4000-8000-000000000101";
const I2 = "3f2b1c4d-0000-4000-8000-000000000102";
const I3 = "3f2b1c4d-0000-4000-8000-000000000103";

const pack = (over: Partial<PackRow> = {}): PackRow => ({
  key: "hindu",
  name: "Hindu (North Indian)",
  description: "",
  status: "draft",
  reviewed_by_name: null,
  reviewed_at: null,
  review_note: null,
  published_snapshot: null,
  published_at: null,
  updated_at: "2026-12-11T00:00:00Z",
  ...over,
});
const item = (id: string, over: Partial<PackItem> = {}): PackItem => ({
  id,
  pack_key: "hindu",
  kind: "event",
  item_key: "mehndi",
  title: "Mehndi",
  body: "",
  dress_code: null,
  default_visibility: "invited",
  vendor_categories: [],
  sort: 0,
  archived: false,
  ...over,
});
const db = (p: PackRow | null, items: PackItem[] = [], extra: Record<string, unknown> = {}) =>
  mockSb({ tradition_packs: { data: p }, tradition_pack_items: [{ data: items }, { data: { id: I3 } }], ...extra } as never);

describe("slugKey", () => {
  it("makes item keys", () => {
    expect(slugKey("Garba / Raas")).toBe("garba_raas");
    expect(slugKey("Anand Kāraj")).toBe("anand_karaj");
  });
});

describe("createPack", () => {
  it("creates a draft and logs it", async () => {
    const { sb, called } = mockSb({ tradition_packs: { data: null } });
    const r = await createPack(sb, ADMIN, { key: "hindu", name: "Hindu (North Indian)", description: "" });
    expect(r.ok && r.data.key).toBe("hindu");
    expect(called("tradition_packs", "insert")[0].args[0]).toMatchObject({ key: "hindu", status: "draft" });
    expect(called("rpc:admin_log", "rpc")[0].args[0]).toMatchObject({ p_action: "tradition_pack_create", p_target_type: "tradition_pack" });
  });
  it("explains a taken key", async () => {
    const { sb } = mockSb({ tradition_packs: { error: { message: "duplicate key value violates unique constraint" } } });
    const r = await createPack(sb, ADMIN, { key: "hindu", name: "Hindu", description: "" });
    expect(!r.ok && r.error).toMatch(/already used/);
  });
});

describe("saveItem", () => {
  it("adds an event with a key from its title, after the others", async () => {
    const { sb, called } = db(pack(), [item(I1, { sort: 20 })]);
    const r = await saveItem(sb, ADMIN, {
      packKey: "hindu",
      kind: "event",
      title: "Haldi",
      body: "Turmeric paste for good luck.",
      dressCode: "Yellow",
      defaultVisibility: "invited",
      vendorCategories: ["makeup_artist", "photographer"],
    });
    expect(r.ok).toBe(true);
    expect(called("tradition_pack_items", "insert")[0].args[0]).toMatchObject({
      pack_key: "hindu",
      kind: "event",
      item_key: "haldi",
      sort: 30,
      dress_code: "Yellow",
      default_visibility: "invited",
      vendor_categories: ["makeup_artist", "photographer"],
    });
  });

  it("never reuses an item key, even of a removed item", async () => {
    const { sb, called } = db(pack(), [item(I1, { archived: true })]);
    await saveItem(sb, ADMIN, { packKey: "hindu", kind: "event", title: "Mehndi", body: "" });
    expect(called("tradition_pack_items", "insert")[0].args[0]).toMatchObject({ item_key: "mehndi_2" });
  });

  it("drops event-only fields from explainers and FAQs, and needs an answer", async () => {
    const { sb, called } = db(pack());
    await saveItem(sb, ADMIN, { packKey: "hindu", kind: "explainer", title: "Saat phere", body: "Seven vows.", dressCode: "x", vendorCategories: ["dj"] });
    expect(called("tradition_pack_items", "insert")[0].args[0]).toMatchObject({ dress_code: null, vendor_categories: [], default_visibility: "everyone" });
    expect((await saveItem(sb, ADMIN, { packKey: "hindu", kind: "faq", title: "What do I wear?", body: "" })).ok).toBe(false);
  });

  it("only accepts real vendor categories", async () => {
    const { sb } = db(pack());
    expect((await saveItem(sb, ADMIN, { packKey: "hindu", kind: "event", title: "Baraat", body: "", vendorCategories: ["dhol_player"] })).ok).toBe(false);
  });

  it("edits in place but won't change an item's kind", async () => {
    const { sb, called } = db(pack(), [item(I1)]);
    expect((await saveItem(sb, ADMIN, { packKey: "hindu", id: I1, kind: "event", title: "Mehndi night", body: "Henna." })).ok).toBe(true);
    expect(called("tradition_pack_items", "update")[0].args[0]).toMatchObject({ title: "Mehndi night" });
    const again = db(pack(), [item(I1)]);
    expect((await saveItem(again.sb, ADMIN, { packKey: "hindu", id: I1, kind: "faq", title: "Q", body: "A" })).ok).toBe(false);
  });

  it("won't edit an archived pack", async () => {
    const { sb } = db(pack({ status: "archived" }));
    expect((await saveItem(sb, ADMIN, { packKey: "hindu", kind: "event", title: "X", body: "" })).ok).toBe(false);
  });
});

describe("moveItem", () => {
  it("renumbers the kind's items in the new order", async () => {
    const items = [item(I1, { sort: 0, item_key: "a" }), item(I2, { sort: 10, item_key: "b" }), item(I3, { sort: 20, item_key: "c" })];
    const { sb, called } = mockSb({ tradition_packs: { data: pack() }, tradition_pack_items: { data: items } });
    await moveItem(sb, ADMIN, { packKey: "hindu", id: I3, by: -1 });
    const updates = called("tradition_pack_items", "update").map((c) => c.args[0]);
    expect(updates).toEqual([{ sort: 10 }, { sort: 20 }]); // c moves to 10, b to 20
  });
});

describe("review", () => {
  it("sends a draft with items for review", async () => {
    const { sb, called } = db(pack(), [item(I1)]);
    expect((await sendForReview(sb, ADMIN, "hindu")).ok).toBe(true);
    expect(called("tradition_packs", "update")[0].args[0]).toMatchObject({ status: "in_review" });
  });
  it("needs at least one item, and only from draft", async () => {
    expect((await sendForReview(db(pack(), [item(I1, { archived: true })]).sb, ADMIN, "hindu")).ok).toBe(false);
    expect((await sendForReview(db(pack({ status: "published" }), [item(I1)]).sb, ADMIN, "hindu")).ok).toBe(false);
  });
  it("publishes with the reviewer's name, date and note through the database", async () => {
    const { sb, called } = mockSb();
    const r = await publishPack(sb, ADMIN, { key: "hindu", reviewer: " Priya S. ", reviewedOn: "2026-12-10", note: "Read every item." });
    expect(r.ok).toBe(true);
    expect(called("rpc:publish_tradition_pack", "rpc")[0].args[0]).toEqual({
      p_admin: ADMIN,
      p_key: "hindu",
      p_reviewer: "Priya S.",
      p_reviewed_on: "2026-12-10",
      p_note: "Read every item.",
    });
  });
  it("won't publish without a reviewer, a real date and a note", async () => {
    const { sb, called } = mockSb();
    for (const bad of [
      { reviewer: "", reviewedOn: "2026-12-10", note: "ok note" },
      { reviewer: "Priya", reviewedOn: "yesterday", note: "ok note" },
      { reviewer: "Priya", reviewedOn: "2026-12-10", note: "" },
    ])
      expect((await publishPack(sb, ADMIN, { key: "hindu", ...bad })).ok).toBe(false);
    expect(called("rpc:publish_tradition_pack", "rpc")).toHaveLength(0);
  });
});

describe("setPackArchived", () => {
  it("won't archive a pack a template still offers", async () => {
    const { sb } = mockSb({ tradition_packs: { data: pack({ status: "published" }) }, tradition_pack_items: { data: [] }, site_templates: { data: [{ name: "Gathbandhan", traditions: { mode: "pick_one", packs: ["hindu"] } }] } });
    const r = await setPackArchived(sb, ADMIN, { key: "hindu", archived: true });
    expect(!r.ok && r.error).toMatch(/Gathbandhan/);
  });
  it("comes back live if it had reviewed content, otherwise as a draft", async () => {
    const live = mockSb({ tradition_packs: { data: pack({ status: "archived", published_snapshot: { items: [] } }) }, tradition_pack_items: { data: [] } });
    const a = await setPackArchived(live.sb, ADMIN, { key: "hindu", archived: false });
    expect(a.ok && a.data.status).toBe("published");
    const never = mockSb({ tradition_packs: { data: pack({ status: "archived" }) }, tradition_pack_items: { data: [] } });
    const b = await setPackArchived(never.sb, ADMIN, { key: "hindu", archived: false });
    expect(b.ok && b.data.status).toBe("draft");
  });
});

describe("listPacks", () => {
  it("counts live items and the templates offering each pack", async () => {
    const { sb } = mockSb({
      tradition_packs: { data: [pack({ status: "in_review", published_snapshot: { items: [] }, reviewed_by_name: "Priya" }), pack({ key: "sikh", name: "Sikh" })] },
      tradition_pack_items: { data: [{ pack_key: "hindu", archived: false }, { pack_key: "hindu", archived: true }, { pack_key: "sikh", archived: false }] },
      site_templates: { data: [{ traditions: { packs: ["hindu", "sikh"] } }, { traditions: { packs: ["hindu"] } }, { traditions: null }] },
    });
    const rows = await listPacks(sb);
    expect(rows[0]).toMatchObject({ key: "hindu", status: "in_review", live: true, items: 1, templates: 2, reviewer: "Priya" });
    expect(rows[1]).toMatchObject({ key: "sikh", live: false, items: 1, templates: 1 });
  });
});
