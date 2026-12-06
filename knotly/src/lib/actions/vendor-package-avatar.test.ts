import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/embeddings", () => ({ refreshVendorEmbedding: vi.fn(), embedText: vi.fn() }));
vi.mock("@/lib/storage", () => import("@/lib/storage/fake"));
import { fakeStorage } from "@/lib/storage/fake";
import { mockSb, UUID } from "./test-utils";
import {
  deletePackageAndAvatar,
  removePackageAvatar,
  requestPackageAvatarUpload,
  setPackageAvatar,
} from "./vendor-package-avatar";

beforeEach(() => fakeStorage.reset());

const ME = UUID;
const PKG = "9b2f0c1e-7d3a-4c55-9e1f-2a3b4c5d6e7f";
const OTHER = "223e4567-e89b-42d3-a456-426614174000";
const NEW = `${ME}/0f2f0c1e-7d3a-4c55-9e1f-2a3b4c5d6e7f-pkg.webp`;
const OLD = `${ME}/1f2f0c1e-7d3a-4c55-9e1f-2a3b4c5d6e7f-pkg.webp`;

const removed = () => fakeStorage.calls.filter((c) => c.startsWith("remove:portfolio/")).map((c) => c.slice("remove:portfolio/".length));

describe("requestPackageAvatarUpload", () => {
  it("gives a ticket for a -pkg file in the vendor's folder", async () => {
    const m = mockSb({ vendor_packages: { data: { id: PKG, avatar_path: null } } });
    const r = await requestPackageAvatarUpload(m.sb, ME, { packageId: PKG, contentType: "image/webp", bytes: 20_000 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.path).toMatch(new RegExp(`^${ME}/[0-9a-f-]{36}-pkg\\.webp$`));
    expect(fakeStorage.calls).toEqual([`ticket:portfolio/${r.data.path}`]);
  });

  it("refuses another vendor's package", async () => {
    const m = mockSb({ vendor_packages: { data: null } });
    const r = await requestPackageAvatarUpload(m.sb, ME, { packageId: PKG, contentType: "image/webp", bytes: 20_000 });
    expect(r).toEqual({ ok: false, error: "Package not found." });
    expect(fakeStorage.calls).toEqual([]);
  });

  it("refuses images over the size limit before touching anything", async () => {
    const m = mockSb();
    const r = await requestPackageAvatarUpload(m.sb, ME, { packageId: PKG, contentType: "image/webp", bytes: 300_000 });
    expect(r.ok).toBe(false);
    expect(m.calls).toEqual([]);
  });
});

describe("setPackageAvatar", () => {
  it("records the image and deletes the previous one", async () => {
    const m = mockSb({ vendor_packages: [{ data: { id: PKG, avatar_path: OLD } }, { data: [{ id: PKG }] }] });
    const r = await setPackageAvatar(m.sb, ME, { packageId: PKG, path: NEW });
    expect(r).toEqual({ ok: true, data: { path: NEW } });
    expect(m.called("vendor_packages", "update")[0].args[0]).toMatchObject({ avatar_path: NEW });
    expect(removed()).toEqual([OLD]);
  });

  it("refuses files outside the vendor's folder, and portfolio photos", async () => {
    const m = mockSb();
    expect((await setPackageAvatar(m.sb, ME, { packageId: PKG, path: `${OTHER}/0f2f0c1e-7d3a-4c55-9e1f-2a3b4c5d6e7f-pkg.webp` })).ok).toBe(false);
    expect((await setPackageAvatar(m.sb, ME, { packageId: PKG, path: `${ME}/0f2f0c1e-7d3a-4c55-9e1f-2a3b4c5d6e7f.webp` })).ok).toBe(false);
    expect(m.calls).toEqual([]);
    expect(removed()).toEqual([]);
  });

  it("deletes the upload when it didn't arrive or doesn't fit", async () => {
    fakeStorage.missing.add(NEW);
    const m = mockSb({ vendor_packages: { data: { id: PKG, avatar_path: OLD } } });
    const r = await setPackageAvatar(m.sb, ME, { packageId: PKG, path: NEW });
    expect(r.ok).toBe(false);
    expect(m.called("vendor_packages", "update")).toEqual([]);
    expect(removed()).toEqual([NEW]);
  });

  it("deletes the upload when the package isn't the vendor's", async () => {
    const m = mockSb({ vendor_packages: { data: null } });
    const r = await setPackageAvatar(m.sb, ME, { packageId: PKG, path: NEW });
    expect(r).toEqual({ ok: false, error: "Package not found." });
    expect(removed()).toEqual([NEW]);
  });
});

describe("removePackageAvatar", () => {
  it("clears the column and deletes the file", async () => {
    const m = mockSb({ vendor_packages: [{ data: { id: PKG, avatar_path: OLD } }, { data: null }] });
    const r = await removePackageAvatar(m.sb, ME, { packageId: PKG });
    expect(r).toEqual({ ok: true, data: { removed: true } });
    expect(m.called("vendor_packages", "update")[0].args[0]).toMatchObject({ avatar_path: null });
    expect(removed()).toEqual([OLD]);
  });

  it("does nothing when there's no image", async () => {
    const m = mockSb({ vendor_packages: { data: { id: PKG, avatar_path: null } } });
    expect(await removePackageAvatar(m.sb, ME, { packageId: PKG })).toEqual({ ok: true, data: { removed: false } });
    expect(removed()).toEqual([]);
  });
});

describe("deletePackageAndAvatar", () => {
  it("deletes the package's image file with the package", async () => {
    const m = mockSb({
      vendors: { data: { id: ME, published: false, vendor_packages: [{}, {}] } },
      vendor_packages: [{ data: { id: PKG, avatar_path: OLD } }, { data: [{ id: PKG }] }, { data: [{ price: 2600 }] }],
    });
    const r = await deletePackageAndAvatar(m.sb, ME, { id: PKG });
    expect(r.ok).toBe(true);
    expect(removed()).toEqual([OLD]);
  });

  it("keeps the file when the delete is refused", async () => {
    const m = mockSb({
      vendors: { data: { id: ME, published: true, vendor_packages: [{}] } },
      vendor_packages: { data: { id: PKG, avatar_path: OLD } },
    });
    const r = await deletePackageAndAvatar(m.sb, ME, { id: PKG });
    expect(r.ok).toBe(false);
    expect(removed()).toEqual([]);
  });
});
