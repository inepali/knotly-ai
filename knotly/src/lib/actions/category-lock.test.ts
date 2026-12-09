import { describe, it, expect, vi } from "vitest";
import {
  cancelCategoryChange,
  categoryBanner,
  decideCategoryRequest,
  decisionEmail,
  friendlyError,
  needsCategoryConfirm,
  passCategoryChangedLead,
  projectsToRefill,
  releaseVendorCategory,
  requestCategoryChange,
  type CategoryRequest,
} from "./category-lock";
import { mockSb, UUID } from "./test-utils";

type Send = (to: string, subject: string, text: string, link: string) => Promise<unknown>;
const sender = () => vi.fn<Send>(async () => ({}));
const deps = (send = sender()) => ({ send, siteUrl: "https://www.knotly.net" });

const req = (over: Partial<CategoryRequest> = {}): CategoryRequest => ({
  id: UUID,
  from_category: "photographer",
  to_category: "videographer",
  status: "pending",
  admin_note: null,
  created_at: "2026-12-01T00:00:00Z",
  decided_at: null,
  ...over,
});

describe("needsCategoryConfirm", () => {
  it("asks before the save that locks the category", () => {
    expect(needsCategoryConfirm(false, "photographer")).toBe(true);
    expect(needsCategoryConfirm(true, "photographer")).toBe(false);
    expect(needsCategoryConfirm(false, "")).toBe(false);
  });
});

describe("categoryBanner", () => {
  const now = Date.parse("2026-12-09T00:00:00Z");
  it("shows a pending request", () => {
    expect(categoryBanner(true, req(), now)?.kind).toBe("pending");
  });
  it("tells a released vendor to choose again, until they do", () => {
    const r = req({ status: "released", decided_at: "2026-12-08T00:00:00Z" });
    expect(categoryBanner(false, r, now)?.kind).toBe("released");
    expect(categoryBanner(true, r, now)).toBeNull();
  });
  it("shows a recent decline only", () => {
    expect(categoryBanner(true, req({ status: "declined", decided_at: "2026-12-08T00:00:00Z" }), now)?.kind).toBe("declined");
    expect(categoryBanner(true, req({ status: "declined", decided_at: "2026-11-01T00:00:00Z" }), now)).toBeNull();
  });
  it("nothing without a request", () => {
    expect(categoryBanner(true, null, now)).toBeNull();
  });
});

describe("friendlyError", () => {
  it("keeps the database's vendor-facing reasons and hides the rest", () => {
    expect(friendlyError("P0001: You already have a request waiting.")).toBe("You already have a request waiting.");
    expect(friendlyError("relation x does not exist")).toBe("Something went wrong. Please try again.");
  });
});

describe("requestCategoryChange", () => {
  it("sends through the database function", async () => {
    const { sb, called } = mockSb({}, { data: "r1" });
    const r = await requestCategoryChange(sb, "v1", { to: "videographer", note: "  I shoot video " });
    expect(r).toEqual({ ok: true, data: { requestId: "r1" } });
    expect(called("rpc:vendor_request_category_change", "rpc")[0].args[0]).toEqual({ p_to: "videographer", p_note: "I shoot video" });
  });
  it("rejects an unknown category or a long note", async () => {
    const { sb } = mockSb();
    expect((await requestCategoryChange(sb, "v1", { to: "astronaut" })).ok).toBe(false);
    expect((await requestCategoryChange(sb, "v1", { to: "dj", note: "x".repeat(501) })).ok).toBe(false);
  });
  it("explains a pending request", async () => {
    const { sb } = mockSb({}, { error: { message: "You already have a request waiting." } });
    expect(await requestCategoryChange(sb, "v1", { to: "dj" })).toEqual({ ok: false, error: "You already have a request waiting." });
  });
});

describe("cancel and pass", () => {
  it("cancels by id", async () => {
    const { sb, called } = mockSb({}, { data: null });
    expect((await cancelCategoryChange(sb, "v1", { requestId: UUID })).ok).toBe(true);
    expect(called("rpc:vendor_cancel_category_change", "rpc")[0].args[0]).toEqual({ p_request: UUID });
  });
  it("passes on a read-only lead", async () => {
    const { sb, called } = mockSb({}, { data: null });
    expect((await passCategoryChangedLead(sb, "v1", { threadId: UUID })).ok).toBe(true);
    expect(called("rpc:vendor_pass_category_changed_lead", "rpc")[0].args[0]).toEqual({ p_thread: UUID });
    expect((await passCategoryChangedLead(sb, "v1", { threadId: "nope" })).ok).toBe(false);
  });
});

describe("projectsToRefill", () => {
  it("returns each couple once", async () => {
    const { sb } = mockSb({ threads: { data: [{ project_id: "p1" }, { project_id: "p2" }, { project_id: "p1" }] } });
    expect(await projectsToRefill(sb, "v1", "photographer")).toEqual(["p1", "p2"]);
  });
});

describe("decideCategoryRequest", () => {
  it("release unlocks and emails the vendor", async () => {
    const send = sender();
    const { sb, called } = mockSb(
      { vendors: { data: { category: "photographer" } }, profiles: { data: { email: "v@b.co" } } },
      { data: "v1" }
    );
    const r = await decideCategoryRequest(sb, "admin1", { requestId: UUID, release: true }, deps(send));
    expect(r).toEqual({ ok: true, data: { vendorId: "v1" } });
    expect(called("rpc:admin_decide_category_request", "rpc")[0].args[0]).toEqual({ p_admin: "admin1", p_request: UUID, p_release: true, p_note: null });
    expect(send).toHaveBeenCalledWith("v@b.co", "You can change what you do on Knotly", expect.stringMatching(/aren't refundable/), "https://www.knotly.net/vendor/dashboard/business");
  });
  it("declining needs a note", async () => {
    const { sb, called } = mockSb();
    expect(await decideCategoryRequest(sb, "admin1", { requestId: UUID, release: false, note: " " }, deps())).toEqual({
      ok: false,
      error: "Add a note for the vendor.",
    });
    expect(called("rpc:admin_decide_category_request", "rpc")).toHaveLength(0);
  });
  it("a request already decided says so", async () => {
    const { sb } = mockSb({}, { error: { message: "This request was already decided." } });
    expect(await decideCategoryRequest(sb, "admin1", { requestId: UUID, release: true }, deps())).toEqual({
      ok: false,
      error: "This request was already decided.",
    });
  });
});

describe("releaseVendorCategory", () => {
  it("needs a note and emails the vendor", async () => {
    const send = sender();
    const { sb } = mockSb({ profiles: { data: { email: "v@b.co" } } }, { data: null });
    expect((await releaseVendorCategory(sb, "admin1", { vendorId: UUID, note: "" }, deps(send))).ok).toBe(false);
    expect((await releaseVendorCategory(sb, "admin1", { vendorId: UUID, note: "after a call" }, deps(send))).ok).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("decisionEmail", () => {
  it("a decline names the kept category and the note", () => {
    expect(decisionEmail(false, "photographer", "You shoot stills.").text).toBe("We kept your category as Photographer. You shoot stills.");
  });
});
