import { beforeEach, describe, it, expect, vi } from "vitest";
import { fakeStorage } from "@/lib/storage/fake";
import { mockSb } from "./actions/test-utils";
import {
  assetPaths,
  blankDesign,
  createTemplate,
  listTemplates,
  requestTemplateUpload,
  saveTemplateDraft,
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
  it("counts sites and flags unpublished changes", async () => {
    const pub = row({ status: "published", published_version: 1, updated_at: "2026-12-10T12:00:00Z" });
    const fresh = row({ id: OTHER, key: "fresh", name: "Fresh" });
    const { sb } = mockSb({
      site_templates: { data: [pub, fresh] },
      site_template_versions: { data: [{ template_id: T, version: 1, published_at: "2026-12-10T10:00:00Z" }] },
      wedding_sites: { data: [{ template_id: T }, { template_id: T }, { template_id: null }] },
    });
    const rows = await listTemplates(sb);
    expect(rows[0]).toMatchObject({ id: T, usedBy: 2, publishedAt: "2026-12-10T10:00:00Z", unpublished: true });
    expect(rows[1]).toMatchObject({ id: OTHER, usedBy: 0, publishedAt: null, unpublished: true });
    expect(rows[0].swatches).toEqual([legacyDesign("classic").palettes[0].accent]);
  });
});
