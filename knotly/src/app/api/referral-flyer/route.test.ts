import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  me: { sb: {}, userId: "v1" } as { error?: string; sb?: unknown; userId?: string },
  quota: true,
  quotaKeys: [] as string[],
  loadedFor: [] as string[],
  data: {
    url: "https://www.knotly.net/join?ref=BIGDAY",
    code: "BIGDAY",
    referredLine: "Referred by Sanjay · Big Day Story Photography",
    rewardLine: "Free to join. Get $20 in credit with code BIGDAY once you're verified.",
    launchLine: "Now launching in Charlotte & the Carolinas",
  } as Record<string, string> | null,
}));

vi.mock("@/lib/vendor-session", () => ({ vendorOrError: async () => h.me }));
vi.mock("@/lib/help-limit", () => ({
  takeHelpQuota: async (s: string) => {
    h.quotaKeys.push(s);
    return h.quota;
  },
}));
vi.mock("@/lib/flyer/load", () => ({
  loadFlyerData: async (_sb: unknown, id: string) => {
    h.loadedFor.push(id);
    return h.data;
  },
}));

import { GET } from "./route";

const get = (qs = "") => GET(new Request(`https://knotly.test/api/referral-flyer${qs}`));

beforeEach(() => {
  h.me = { sb: {}, userId: "v1" };
  h.quota = true;
  h.quotaKeys = [];
  h.loadedFor = [];
  h.data = {
    url: "https://www.knotly.net/join?ref=BIGDAY",
    code: "BIGDAY",
    referredLine: "Referred by Sanjay · Big Day Story Photography",
    rewardLine: "Free to join. Get $20 in credit with code BIGDAY once you're verified.",
    launchLine: "Now launching in Charlotte & the Carolinas",
  };
});

describe("GET /api/referral-flyer", () => {
  it("returns the PDF as a download named after the code", async () => {
    const res = await get("?color=%23A63D57");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="knotly-referral-flyer-BIGDAY.pdf"');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(String.fromCharCode(...bytes.slice(0, 8))).toBe("%PDF-1.4");
  });

  it("uses Knotly teal when no color is given", async () => {
    expect((await get()).status).toBe(200);
  });

  it("refuses a color that isn't #RRGGBB, before any work", async () => {
    for (const c of ["red", "%23FFF", "%23GGGGGG", "%23007595)%20Tj"]) {
      const res = await get(`?color=${c}`);
      expect(res.status).toBe(400);
    }
    expect(h.quotaKeys).toEqual([]);
  });

  it("is for signed-in vendors only", async () => {
    h.me = { error: "Please sign in." };
    expect((await get()).status).toBe(401);
    h.me = { error: "This is for vendor accounts." };
    expect((await get()).status).toBe(403);
  });

  it("always uses the signed-in vendor's own code, ignoring the query", async () => {
    await get("?color=%23007595&code=SOMEONE&vendor=v2");
    expect(h.loadedFor).toEqual(["v1"]);
  });

  it("counts against a per-vendor daily limit", async () => {
    await get();
    expect(h.quotaKeys).toEqual(["flyer:u:v1"]);
    h.quota = false;
    expect((await get()).status).toBe(429);
  });

  it("asks for business details first when there's no code yet", async () => {
    h.data = null;
    expect((await get()).status).toBe(409);
  });
});
