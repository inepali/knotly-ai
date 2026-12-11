import { beforeEach, describe, it, expect, vi } from "vitest";
import { fakeStorage } from "@/lib/storage/fake";
import { mockSb } from "./actions/test-utils";
import {
  assetPaths,
  blankDesign,
  changedParts,
  createTemplate,
  deleteTemplate,
  listTemplates,
  publishChecks,
  publishTemplate,
  requestTemplateUpload,
  restoreVersion,
  saveTemplateDraft,
  setTemplateArchived,
  snapshotOf,
  suggestTemplateKey,
  type TemplateRow,
} from "./site-template-admin";
import { TemplateDesign, legacyDesign } from "./site-templates";
import { defaultSections } from "./wedding-site";

vi.mock("@/lib/storage", () => import("@/lib/storage/fake"));
beforeEach(() => fakeStorage.reset());

const T = "3f2b1c4d-0000-4000-8000-000000000001";
const OTHER = "3f2b1c4d-0000-4000-8000-000000000002";
const ADMIN = "123e4567-e89b-42d3-a456-426614174000";

const row = (over: Partial<TemplateRow> = {}): TemplateRow => ({
  id: T,
  key: "red_thread",
  name: "Red Thread",
  description: "",
  tags: ["Chinese"],
  status: "draft",
  design: legacyDesign("classic"),
  starter_sections: defaultSections(),
  traditions: { mode: "none", packs: [] },
  preview_path: null,
  sort: 100,
  version: 1,
  published_version: null,
  updated_at: "2026-12-10T00:00:00Z",
  ...over,
});

const draft = (over: Record<string, unknown> = {}) => ({
  id: T,
  name: "Red Thread",
  key: "red_thread",
  description: "For Chinese weddings",
  tags: ["Chinese", "East Asian", "Chinese"],
  sort: 20,
  previewPath: null,
  design: legacyDesign("classic"),
  starterSections: defaultSections(),
  ...over,
});

describe("helpers", () => {
  it("suggests a key from the name", () => {
    expect(suggestTemplateKey("Red Thread")).toBe("red_thread");
    expect(suggestTemplateKey("  Two Strands!! ")).toBe("two_strands");
    expect(suggestTemplateKey("Señorita Rosé")).toBe("senorita_rose");
  });
  it("starts new templates from a valid blank design", () => {
    expect(TemplateDesign.safeParse(blankDesign()).success).toBe(true);
  });
  it("lists the images a template uses", () => {
    const design = { ...legacyDesign("classic"), pattern: { kind: "image", path: "a", opacity: 0.05 }, motif: { path: "b" } };
    expect(assetPaths(design, "p")).toEqual(["p", "a", "b"]);
    expect(assetPaths(legacyDesign("classic"), null)).toEqual([]);
  });
});

describe("createTemplate", () => {
  it("creates a blank draft and logs it", async () => {
    const { sb, called } = mockSb({ site_templates: { data: { id: T } } });
    const r = await createTemplate(sb, ADMIN, { name: "Gathbandhan", key: "gathbandhan", from: "blank" });
    expect(r.ok && r.data.id).toBe(T);
    const ins = called("site_templates", "insert")[0].args[0] as Record<string, unknown>;
    expect(ins).toMatchObject({ key: "gathbandhan", name: "Gathbandhan", status: "draft", created_by: ADMIN });
    expect(TemplateDesign.safeParse(ins.design).success).toBe(true);
    expect(called("rpc:admin_log", "rpc")[0].args[0]).toMatchObject({ p_action: "site_template_create", p_target_type: "site_template", p_target_id: T });
  });

  it("copies another template's design and starter sections, never its status", async () => {
    const src = row({ id: OTHER, key: "classic", status: "published", published_version: 1, tags: ["Classic"] });
    const { sb, called } = mockSb({ site_templates: [{ data: src }, { data: { id: T } }] });
    const r = await createTemplate(sb, ADMIN, { name: "Classic copy", key: "classic_copy", from: OTHER });
    expect(r.ok).toBe(true);
    expect(called("site_templates", "insert")[0].args[0]).toMatchObject({ key: "classic_copy", status: "draft", tags: ["Classic"], design: src.design });
  });

  it("explains a taken key", async () => {
    const { sb } = mockSb({ site_templates: { data: null, error: { message: 'duplicate key value violates unique constraint "site_templates_key_key"' } } });
    const r = await createTemplate(sb, ADMIN, { name: "Classic", key: "classic", from: "blank" });
    expect(!r.ok && r.error).toMatch(/already used/);
  });

  it("rejects bad keys", async () => {
    const { sb } = mockSb();
    for (const key of ["A", "Red Thread", "_x_", "ab"]) {
      expect((await createTemplate(sb, ADMIN, { name: "X", key, from: "blank" })).ok).toBe(false);
    }
  });
});

describe("saveTemplateDraft", () => {
  it("saves the draft with de-duplicated tags and logs it", async () => {
    const { sb, called } = mockSb({ site_templates: { data: row() } });
    const r = await saveTemplateDraft(sb, ADMIN, draft());
    expect(r.ok).toBe(true);
    const upd = called("site_templates", "update")[0].args[0] as Record<string, unknown>;
    expect(upd).toMatchObject({ key: "red_thread", name: "Red Thread", tags: ["Chinese", "East Asian"], sort: 20, updated_by: ADMIN });
    expect(called("rpc:admin_log", "rpc")[0].args[0]).toMatchObject({ p_action: "site_template_update" });
  });

  it("locks the key after the first publish, but the name can change", async () => {
    const published = row({ status: "published", published_version: 1 });
    const { sb } = mockSb({ site_templates: { data: published } });
    const renamed = await saveTemplateDraft(sb, ADMIN, draft({ name: "Red Thread (new)" }));
    expect(renamed.ok).toBe(true);
    const rekeyed = await saveTemplateDraft(sb, ADMIN, draft({ key: "red_string" }));
    expect(!rekeyed.ok && rekeyed.error).toMatch(/key can't change/);
  });

  it("refuses an invalid design (no CSS sneaks in)", async () => {
    const { sb, called } = mockSb({ site_templates: { data: row() } });
    const bad = legacyDesign("classic");
    bad.palettes[0] = { ...bad.palettes[0], bg: "red; background:url(x)" };
    expect((await saveTemplateDraft(sb, ADMIN, draft({ design: bad }))).ok).toBe(false);
    expect(called("site_templates", "update")).toHaveLength(0);
  });

  it("won't edit an archived template", async () => {
    const { sb } = mockSb({ site_templates: { data: row({ status: "archived", published_version: 1 }) } });
    expect((await saveTemplateDraft(sb, ADMIN, draft())).ok).toBe(false);
  });

  it("only accepts new images from this template's own folder, once uploaded", async () => {
    const own = `site-templates/${T}/3f2b1c4d-0000-4000-8000-0000000000aa.webp`;
    const foreign = `site-templates/${OTHER}/3f2b1c4d-0000-4000-8000-0000000000bb.webp`;
    const { sb } = mockSb({ site_templates: { data: row() } });

    expect((await saveTemplateDraft(sb, ADMIN, draft({ previewPath: own }))).ok).toBe(true);
    expect(fakeStorage.calls).toContain(`verify:sites/${own}`);

    const r = await saveTemplateDraft(sb, ADMIN, draft({ design: { ...legacyDesign("classic"), motif: { path: foreign } } }));
    expect(!r.ok && r.error).toMatch(/Upload images to this template/);

    fakeStorage.missing.add(own);
    expect((await saveTemplateDraft(sb, ADMIN, draft({ previewPath: own }))).ok).toBe(false);
  });

  it("keeps images a copied template already had, even from another folder", async () => {
    const copied = `site-templates/${OTHER}/3f2b1c4d-0000-4000-8000-0000000000cc.webp`;
    const design = { ...legacyDesign("classic"), motif: { path: copied } };
    const { sb } = mockSb({ site_templates: { data: row({ design }) } });
    expect((await saveTemplateDraft(sb, ADMIN, draft({ design }))).ok).toBe(true);
    expect(fakeStorage.calls.filter((c) => c.startsWith("verify:"))).toHaveLength(0);
  });
});

describe("requestTemplateUpload", () => {
  it("signs an upload into the template's folder", async () => {
    const { sb } = mockSb({ site_templates: { data: row() } });
    const r = await requestTemplateUpload(sb, { templateId: T, contentType: "image/webp", bytes: 50_000 });
    expect(r.ok && r.data.path).toMatch(new RegExp(`^site-templates/${T}/[0-9a-f-]{36}\\.webp$`));
  });
  it("refuses other file types and missing templates", async () => {
    const { sb } = mockSb({ site_templates: { data: null } });
    expect((await requestTemplateUpload(sb, { templateId: T, contentType: "image/svg+xml", bytes: 10 })).ok).toBe(false);
    expect((await requestTemplateUpload(sb, { templateId: T, contentType: "image/webp", bytes: 10 })).ok).toBe(false);
  });
});

describe("listTemplates", () => {
  it("counts sites and flags unpublished changes by comparing with the live version", async () => {
    const pub = row({ status: "published", published_version: 1, name: "Red Thread (renamed)" });
    const same = row({ id: OTHER, key: "same", status: "published", published_version: 1 });
    const fresh = row({ id: "3f2b1c4d-0000-4000-8000-000000000003", key: "fresh", name: "Fresh" });
    const { sb } = mockSb({
      site_templates: { data: [pub, same, fresh] },
      site_template_versions: {
        data: [
          { template_id: T, version: 1, published_at: "2026-12-10T10:00:00Z", snapshot: snapshotOf(row()) },
          { template_id: OTHER, version: 1, published_at: "2026-12-10T10:00:00Z", snapshot: snapshotOf(same) },
        ],
      },
      wedding_sites: { data: [{ template_id: T }, { template_id: T }, { template_id: null }] },
    });
    const rows = await listTemplates(sb);
    expect(rows[0]).toMatchObject({ id: T, usedBy: 2, publishedAt: "2026-12-10T10:00:00Z", unpublished: true });
    expect(rows[1]).toMatchObject({ id: OTHER, unpublished: false });
    expect(rows[2]).toMatchObject({ usedBy: 0, publishedAt: null, unpublished: true });
    expect(rows[0].swatches).toEqual([legacyDesign("classic").palettes[0].accent]);
  });
});

// ---------- step 4: publishing ----------

const PREVIEW = `site-templates/${T}/3f2b1c4d-0000-4000-8000-0000000000dd.webp`;
const ready = (over: Partial<TemplateRow> = {}) => row({ preview_path: PREVIEW, ...over });

describe("changedParts", () => {
  it("names what changed, ignoring key order in stored JSON", () => {
    const a = snapshotOf(row());
    expect(changedParts(a, snapshotOf(row()))).toEqual([]);
    const reordered = { ...a, design: Object.fromEntries(Object.entries(a.design as object).reverse()) };
    expect(changedParts(a, reordered)).toEqual([]);
    const d = legacyDesign("classic");
    const b = snapshotOf(row({ name: "New", design: { ...d, layout: { ...d.layout, hero: "framed" }, fonts: { ...d.fonts, display: "cinzel" } } }));
    expect(changedParts(a, b)).toEqual(["Name", "Fonts", "Layout"]);
    expect(changedParts(null, a)).toEqual(["First version"]);
  });
});

describe("publishChecks", () => {
  it("passes a ready template", async () => {
    const { sb } = mockSb({ site_templates: { data: [] }, wedding_sites: { data: [] } });
    const checks = await publishChecks(sb, ready());
    expect(checks.every((c) => c.ok)).toBe(true);
  });

  it("flags low contrast, a missing preview, a taken name and a removed color set", async () => {
    const d = legacyDesign("classic");
    d.palettes[0] = { ...d.palettes[0], ink: "#eeeeee" };
    const { sb } = mockSb({ site_templates: { data: [{ id: OTHER }] }, wedding_sites: { data: [{ palette: "gone" }] } });
    const failed = (await publishChecks(sb, row({ design: d }))).filter((c) => !c.ok).map((c) => c.label);
    expect(failed).toEqual([
      "Every color set is easy to read (contrast)",
      "Color sets that sites use are still there",
      "A preview image is set",
      "The name isn't used by another template",
    ]);
  });

  it("needs its tradition packs published", async () => {
    const { sb } = mockSb({ site_templates: { data: [] }, wedding_sites: { data: [] }, tradition_packs: { data: [{ key: "hindu" }] } });
    const checks = await publishChecks(sb, ready({ traditions: { mode: "pick_one", packs: ["hindu", "sikh"] } }));
    expect(checks.find((c) => c.label.startsWith("Its tradition packs"))).toMatchObject({ ok: false, detail: "Not published: sikh" });
  });
});

describe("publishTemplate", () => {
  it("publishes through the database function once the checks pass", async () => {
    const { sb, called } = mockSb({ site_templates: { data: ready() }, wedding_sites: { data: [] } }, { data: 3 });
    const r = await publishTemplate(sb, ADMIN, T);
    expect(r.ok && r.data.version).toBe(3);
    expect(called("rpc:publish_site_template", "rpc")[0].args[0]).toEqual({ p_admin: ADMIN, p_template: T });
  });

  it("stops before the database when a check fails", async () => {
    const { sb, called } = mockSb({ site_templates: { data: row() }, wedding_sites: { data: [] } });
    const r = await publishTemplate(sb, ADMIN, T);
    expect(!r.ok && r.error).toMatch(/Not ready to publish: a preview image is set/);
    expect(called("rpc:publish_site_template", "rpc")).toHaveLength(0);
  });

  it("won't publish an archived template", async () => {
    const { sb } = mockSb({ site_templates: { data: ready({ status: "archived", published_version: 1 }) } });
    expect((await publishTemplate(sb, ADMIN, T)).ok).toBe(false);
  });
});

describe("restoreVersion", () => {
  it("copies a version into the draft and logs restore vs discard", async () => {
    const snap = snapshotOf(row({ name: "Old name" }));
    const { sb, called } = mockSb({
      site_templates: { data: row({ status: "published", published_version: 2 }) },
      site_template_versions: { data: { snapshot: snap } },
    });
    expect((await restoreVersion(sb, ADMIN, { id: T, version: 1 })).ok).toBe(true);
    expect(called("site_templates", "update")[0].args[0]).toMatchObject({ name: "Old name", updated_by: ADMIN });
    expect(called("rpc:admin_log", "rpc")[0].args[0]).toMatchObject({ p_action: "site_template_restore" });
    await restoreVersion(sb, ADMIN, { id: T, version: 2 });
    expect(called("rpc:admin_log", "rpc")[1].args[0]).toMatchObject({ p_action: "site_template_discard" });
  });

  it("refuses a version that doesn't exist", async () => {
    const { sb } = mockSb({ site_templates: { data: row({ published_version: 1, status: "published" }) }, site_template_versions: { data: null } });
    expect((await restoreVersion(sb, ADMIN, { id: T, version: 9 })).ok).toBe(false);
  });
});

describe("archive and delete", () => {
  it("archives a published template and restores it to published", async () => {
    const { sb, called } = mockSb({ site_templates: [{ data: row({ status: "published", published_version: 1 }) }, { data: null }, { data: row({ status: "archived", published_version: 1 }) }] });
    const a = await setTemplateArchived(sb, ADMIN, { id: T, archived: true });
    expect(a.ok && a.data.status).toBe("archived");
    const b = await setTemplateArchived(sb, ADMIN, { id: T, archived: false });
    expect(b.ok && b.data.status).toBe("published");
    expect(called("rpc:admin_log", "rpc").map((c) => (c.args[0] as { p_action: string }).p_action)).toEqual(["site_template_archive", "site_template_unarchive"]);
  });

  it("deletes only never-published, unused templates, with their images", async () => {
    const motif = `site-templates/${T}/3f2b1c4d-0000-4000-8000-0000000000ee.webp`;
    const design = { ...legacyDesign("classic"), motif: { path: motif } };
    const { sb, called } = mockSb({ site_templates: { data: row({ design, preview_path: PREVIEW }) }, wedding_sites: { count: 0 } });
    expect((await deleteTemplate(sb, ADMIN, T)).ok).toBe(true);
    expect(called("site_templates", "delete")).toHaveLength(1);
    expect(fakeStorage.calls).toContain(`remove:sites/${PREVIEW},${motif}`);

    const pub = mockSb({ site_templates: { data: row({ status: "published", published_version: 1 }) } });
    expect((await deleteTemplate(pub.sb, ADMIN, T)).ok).toBe(false);
  });
});
