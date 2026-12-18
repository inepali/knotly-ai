import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  admin: null as unknown,
  after: [] as (() => unknown)[],
  agent: vi.fn<(id: string) => Promise<void>>(async () => {}),
  alert: vi.fn<(db: unknown, vendorId: string, send: unknown) => Promise<null>>(async () => null),
}));
vi.mock("@/lib/supabase/admin", () => ({
  get supabaseAdmin() {
    return h.admin;
  },
}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void h.after.push(fn) }));
vi.mock("@/agent/vendor/responder", () => ({ runVendorAgent: h.agent }));
vi.mock("@/lib/email", () => ({ notify: vi.fn(async () => ({})) }));
vi.mock("@/lib/wallet-alerts", () => ({ sendWalletAlert: h.alert }));

import { advanceWaves, estimateProgress, orderMatches, postProject, projectPostBody, requestMoreEstimates } from "./posting";
import { mockSb } from "./test-utils";

const project = {
  id: "p1",
  wedding_date: "2027-06-05",
  metro_slug: "charlotte-nc",
  guest_count: 120,
  budget_total: 30000,
  style: "boho",
  posted_at: null as string | null,
};
const need = (category: string, extra = {}) => ({ category, budget: null, estimate_cap: 5, ...extra });
const thread = (id: string, status: string, rank: number, category = "photographer", quotes = 0) => ({
  id,
  status,
  queue_rank: rank,
  vendors: { category },
  quotes: Array.from({ length: quotes }, (_, i) => ({ id: `q${i}` })),
});

beforeEach(() => {
  vi.clearAllMocks();
  h.after.length = 0;
  h.admin = mockSb().sb;
});

describe("projectPostBody", () => {
  it("summarizes the wedding for the vendor in plain words", () => {
    const text = projectPostBody(project, { category: "photographer", budget: 3000, estimate_cap: 5 });
    expect(text).toContain("June 5, 2027");
    expect(text).toContain("near Charlotte, NC");
    expect(text).toContain("120 guests");
    expect(text).toContain("photographer");
    expect(text).toContain("$3,000 in mind for this");
  });
  it("tells the vendor how many hours of service are wanted", () => {
    expect(projectPostBody(project, need("dj", { service_hours: 6 }))).toContain("for about 6 hours of service");
    expect(projectPostBody(project, need("dj", { service_hours: 1 }))).toContain("for about 1 hour of service");
    expect(projectPostBody(project, need("dj"))).not.toContain("hours of service");
  });
  it("includes the couple's story and expectations when they wrote them", () => {
    const text = projectPostBody(
      { ...project, love_story: "We met at a bakery.", project_details: "Golden hour portraits, no flash." },
      need("photographer")
    );
    expect(text).toContain("Their story: We met at a bakery.");
    expect(text).toContain("Details and expectations: Golden hour portraits, no flash.");
    expect(projectPostBody(project, need("photographer"))).not.toContain("Their story");
  });
  it("falls back to the total budget", () => {
    expect(projectPostBody(project, need("dj"))).toContain("$30,000 in mind in total");
  });
});

describe("postProject", () => {
  it("needs saved wedding details", async () => {
    const { sb } = mockSb({ couple_projects: { data: null } });
    expect(await postProject(sb, "u1")).toEqual({ ok: false, error: "Save your wedding details first." });
  });

  it("says what is missing", async () => {
    const { sb } = mockSb({
      couple_projects: { data: { ...project, wedding_date: null, metro_slug: null } },
      project_needs: { data: [] },
    });
    const r = await postProject(sb, "u1");
    expect(!r.ok && r.error).toBe("Add your wedding date, your city, at least one vendor type you need before posting.");
  });

  it("on the first post: stamps posted_at, matches every need, queues in rank order, starts the waves", async () => {
    const { sb, called } = mockSb({
      couple_projects: { data: project },
      project_needs: { data: [need("photographer"), need("dj")] },
    });
    const admin = mockSb(
      { threads: [{ data: null }, { data: null }] },
      { data: [{ vendor_id: "v1" }, { vendor_id: "v2" }] }
    );
    h.admin = admin.sb;

    const r = await postProject(sb, "u1");
    expect(r).toEqual({ ok: true, data: { firstPost: true, matched: { photographer: 2, dj: 2 } } });
    expect(called("couple_projects", "update")[0].args[0]).toMatchObject({ posted_at: expect.any(String) });
    expect(admin.calls.filter((c) => c.method === "rpc").map((c) => (c.args[0] as { p_category: string }).p_category)).toEqual([
      "photographer",
      "dj",
    ]);
    const rows = admin.called("threads", "upsert")[0].args[0] as { status: string; origin: string; queue_rank: number }[];
    expect(rows.map((x) => [x.status, x.origin, x.queue_rank])).toEqual([
      ["queued", "post", 1],
      ["queued", "post", 2],
    ]);
    expect(h.after).toHaveLength(1);
  });

  it("after the first post: only matches categories that have no vendors queued yet", async () => {
    const { sb, called } = mockSb({
      couple_projects: { data: { ...project, posted_at: "2026-11-01T00:00:00Z" } },
      project_needs: { data: [need("photographer"), need("florist")] },
    });
    const admin = mockSb({ threads: { data: [{ vendors: { category: "photographer" } }] } }, { data: [] });
    h.admin = admin.sb;

    const r = await postProject(sb, "u1");
    expect(r).toEqual({ ok: true, data: { firstPost: false, matched: { florist: 0 } } });
    expect(called("couple_projects", "update")).toHaveLength(0);
    expect(admin.calls.filter((c) => c.method === "rpc")).toHaveLength(1);
  });

  it("returns a matching error", async () => {
    const { sb } = mockSb({ couple_projects: { data: project }, project_needs: { data: [need("dj")] } });
    h.admin = mockSb({}, { error: { message: "rpc down" } }).sb;
    expect(await postProject(sb, "u1")).toEqual({ ok: false, error: "rpc down" });
  });
});

describe("requestMoreEstimates", () => {
  it("rejects an unknown category", async () => {
    expect((await requestMoreEstimates(mockSb().sb, "u1", { category: "unicorns" })).ok).toBe(false);
  });

  it("only works for a category the couple needs", async () => {
    const { sb } = mockSb({ couple_projects: { data: project }, project_needs: { data: null } });
    expect(await requestMoreEstimates(sb, "u1", { category: "dj" })).toEqual({
      ok: false,
      error: "That isn't one of the vendor types you need.",
    });
  });

  it("raises the cap by 5, up to 50, and resumes the waves", async () => {
    const a = mockSb({ couple_projects: { data: project }, project_needs: { data: { estimate_cap: 5 } } });
    expect(await requestMoreEstimates(a.sb, "u1", { category: "dj" })).toEqual({ ok: true, data: { category: "dj", cap: 10 } });
    expect(h.after).toHaveLength(1);

    const b = mockSb({ couple_projects: { data: project }, project_needs: { data: { estimate_cap: 48 } } });
    const r = await requestMoreEstimates(b.sb, "u1", { category: "dj" });
    expect(r.ok && r.data.cap).toBe(50);
  });
});

describe("advanceWaves", () => {
  it("does nothing for a project that hasn't been posted", async () => {
    h.admin = mockSb({ couple_projects: { data: project } }).sb;
    expect(await advanceWaves("p1")).toEqual({ asked: 0 });
    expect(h.agent).not.toHaveBeenCalled();
  });

  it("asks only as many vendors as the cap leaves room for, then waits", async () => {
    const posted = { ...project, posted_at: "2026-11-01T00:00:00Z" };
    const admin = mockSb({
      couple_projects: { data: posted },
      project_needs: { data: [need("photographer", { estimate_cap: 2 })] },
      threads: [
        // round 1: three queued, nothing yet
        { data: [thread("t3", "queued", 3), thread("t1", "queued", 1), thread("t2", "queued", 2)] },
        { data: [{ id: "t1" }] }, // claim t1
        { data: [{ id: "t2" }] }, // claim t2
        // round 2: two in flight fill the cap
        { data: [thread("t1", "open", 1), thread("t2", "open", 2), thread("t3", "queued", 3)] },
      ],
      messages: { data: null },
    });
    h.admin = admin.sb;

    expect(await advanceWaves("p1")).toEqual({ asked: 2 });
    expect(h.agent.mock.calls.map((c) => c[0]).sort()).toEqual(["t1", "t2"]); // lowest ranks first
    const msgs = admin.called("messages", "insert").map((c) => c.args[0]) as { sender: string; payload: { type: string } }[];
    expect(msgs).toHaveLength(2);
    expect(msgs[0]).toMatchObject({ sender: "system", status: "sent", payload: { type: "project_post" } });
  });

  it("counts estimates already sent toward the cap", async () => {
    const admin = mockSb({
      couple_projects: { data: { ...project, posted_at: "x" } },
      project_needs: { data: [need("photographer", { estimate_cap: 2 })] },
      threads: { data: [thread("a", "quoted", 1, "photographer", 1), thread("b", "quoted", 2, "photographer", 1), thread("c", "queued", 3)] },
    });
    h.admin = admin.sb;
    expect(await advanceWaves("p1")).toEqual({ asked: 0 });
  });

  it("skips a vendor another worker already claimed", async () => {
    const admin = mockSb({
      couple_projects: { data: { ...project, posted_at: "x" } },
      project_needs: { data: [need("photographer", { estimate_cap: 1 })] },
      threads: [{ data: [thread("t1", "queued", 1)] }, { data: [] }],
    });
    h.admin = admin.sb;
    expect(await advanceWaves("p1")).toEqual({ asked: 0 });
    expect(h.agent).not.toHaveBeenCalled();
  });

  it("frees the slot when a vendor's agent throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.agent.mockRejectedValueOnce(new Error("model down"));
    const admin = mockSb({
      couple_projects: { data: { ...project, posted_at: "x" } },
      project_needs: { data: [need("photographer", { estimate_cap: 1 })] },
      threads: [
        { data: [thread("t1", "queued", 1)] },
        { data: [{ id: "t1" }] },
        { data: [thread("t1", "failed", 1)] }, // the "failed" update result, then round 2 state
      ],
    });
    h.admin = admin.sb;
    await advanceWaves("p1");
    const updates = admin.called("threads", "update").map((c) => c.args[0]);
    expect(updates).toContainEqual({ status: "failed" });
  });
});

describe("advanceWaves re-matches categories short of their cap", () => {
  const rpcFor = (admin: ReturnType<typeof mockSb>, matches: unknown[]) => {
    admin.sb.rpc = ((name: string) =>
      Promise.resolve({ data: name === "match_project_vendors" ? matches : true, error: null })) as unknown as typeof admin.sb.rpc;
  };

  it("queues and asks a vendor who became eligible after the post", async () => {
    const admin = mockSb({
      couple_projects: { data: { ...project, posted_at: "x" } },
      project_needs: { data: [need("videographer", { estimate_cap: 2 })] },
      threads: [
        { data: [{ ...thread("t1", "open", 1, "videographer"), vendor_id: "v1" }] }, // one asked, cap 2
        { data: { queue_rank: 1 } }, // last rank
        { data: null }, // upsert the new match
        { data: [{ id: "t9", vendor_id: "v9" }] }, // thread ids for distances
        { data: [{ ...thread("t1", "open", 1, "videographer"), vendor_id: "v1" }, { ...thread("t9", "queued", 2, "videographer"), vendor_id: "v9" }] },
        { data: [{ id: "t9" }] }, // claim t9
        { data: [{ ...thread("t1", "open", 1, "videographer"), vendor_id: "v1" }, { ...thread("t9", "open", 2, "videographer"), vendor_id: "v9" }] },
      ],
      vendors: { data: [{ id: "v9", launch_area_ok: true }] },
      messages: { data: null },
    });
    rpcFor(admin, [{ vendor_id: "v9", distance_miles: 23.3, in_area: true }]);
    h.admin = admin.sb;

    expect(await advanceWaves("p1")).toEqual({ asked: 1 });
    expect(h.agent.mock.calls.map((c) => c[0])).toEqual(["t9"]);
    const rows = admin.called("threads", "upsert")[0].args[0] as { vendor_id: string; status: string; queue_rank: number }[];
    expect(rows).toEqual([expect.objectContaining({ vendor_id: "v9", status: "queued", category: "videographer", queue_rank: 2 })]);
  });

  it("doesn't re-match a category that's already full", async () => {
    const admin = mockSb({
      couple_projects: { data: { ...project, posted_at: "x" } },
      project_needs: { data: [need("photographer", { estimate_cap: 1 })] },
      threads: { data: [thread("a", "quoted", 1, "photographer", 1)] },
    });
    rpcFor(admin, [{ vendor_id: "v9", distance_miles: 5, in_area: true }]);
    h.admin = admin.sb;

    expect(await advanceWaves("p1")).toEqual({ asked: 0 });
    expect(admin.calls.some((c) => c.table === "rpc:match_project_vendors")).toBe(false);
  });
});

describe("advanceWaves and the lead fee", () => {
  it("skips a queued vendor who can't cover the fee and asks the next one", async () => {
    const admin = mockSb(
      {
        couple_projects: { data: { ...project, posted_at: "x" } },
        project_needs: { data: [need("photographer", { estimate_cap: 1 })] },
        threads: [
          { data: [{ ...thread("t1", "queued", 1), vendor_id: "broke" }, { ...thread("t2", "queued", 2), vendor_id: "v2" }] },
          { data: [] }, // t1 marked skipped
          { data: [{ id: "t2" }] }, // claim t2
          { data: [{ ...thread("t2", "open", 2), vendor_id: "v2" }] }, // round 2: cap is full
        ],
        messages: { data: null },
      },
      { data: true }
    );
    // vendor "broke" can't take a lead; everyone else can
    const rpc = admin.sb.rpc.bind(admin.sb);
    admin.sb.rpc = ((name: string, args: { v?: string }) =>
      name === "vendor_can_take_lead" && args?.v === "broke"
        ? Promise.resolve({ data: false, error: null })
        : rpc(name, args)) as typeof admin.sb.rpc;
    h.admin = admin.sb;

    expect(await advanceWaves("p1")).toEqual({ asked: 1 });
    expect(h.agent.mock.calls.map((c) => c[0])).toEqual(["t2"]);
    expect(admin.called("threads", "update").map((c) => c.args[0])).toContainEqual({ status: "skipped" });
    expect(h.alert).toHaveBeenCalledWith(expect.anything(), "broke", expect.anything());
  });
});

describe("estimateProgress", () => {
  it("is empty before there's a wedding", async () => {
    const { sb } = mockSb({ couple_projects: { data: null } });
    expect(await estimateProgress(sb, "u1")).toEqual({ ok: true, data: { posted: false, categories: [] } });
  });

  it("reports per-category counts, including vendors still queued", async () => {
    const { sb } = mockSb({ couple_projects: { data: { ...project, posted_at: "x" } } });
    h.admin = mockSb({
      project_needs: { data: [need("photographer", { estimate_cap: 2 })] },
      threads: { data: [thread("a", "quoted", 1, "photographer", 1), thread("b", "open", 2), thread("c", "queued", 3), thread("d", "declined", 4)] },
    }).sb;
    const r = await estimateProgress(sb, "u1");
    expect(r.ok && r.data.categories).toEqual([{ category: "photographer", cap: 2, estimates: 1, waiting: 1, remaining: 1 }]);
  });
});

describe("orderMatches (service area)", () => {
  const keep = (ids: string[]) => ids; // no shuffle, to see the order
  it("asks every vendor in primary coverage before anyone in extra reach, nearest extra first", () => {
    const order = orderMatches(
      [
        { vendor_id: "far90", distance_miles: "90.0", in_area: false },
        { vendor_id: "near", distance_miles: "12.5", in_area: true },
        { vendor_id: "far70", distance_miles: 70, in_area: false },
        { vendor_id: "unknown", distance_miles: null, in_area: null },
      ],
      keep
    ).map((m) => m.vendor_id);
    expect(order).toEqual(["near", "unknown", "far70", "far90"]);
  });

  it("records each queued vendor's distance for the vendor side", async () => {
    const { sb } = mockSb({ couple_projects: { data: project }, project_needs: { data: [need("photographer")] } });
    const admin = mockSb(
      { threads: [{ data: null }, { data: null }, { data: [{ id: "t1", vendor_id: "v1" }, { id: "t2", vendor_id: "v2" }] }] },
      { data: [{ vendor_id: "v1", distance_miles: "20.0", in_area: true }, { vendor_id: "v2", distance_miles: "82.4", in_area: false }] }
    );
    h.admin = admin.sb;
    await postProject(sb, "u1");
    const rows = admin.called("thread_distances", "upsert")[0].args[0] as { thread_id: string; distance_miles: number; in_area: boolean }[];
    expect(rows).toEqual([
      { thread_id: "t1", distance_miles: 20, in_area: true, zone_id: null, zone_label: null },
      { thread_id: "t2", distance_miles: 82.4, in_area: false, zone_id: null, zone_label: null },
    ]);
    const queued = admin.called("threads", "upsert")[0].args[0] as { vendor_id: string }[];
    expect(queued.at(-1)!.vendor_id).toBe("v2"); // the out-of-area vendor waits until the end
  });
});

describe("postProject with vendors who can't connect yet (phased launch)", () => {
  it("gives them a view-only locked thread with the post, outside the queue", async () => {
    const { sb } = mockSb({
      couple_projects: { data: project },
      project_needs: { data: [need("photographer")] },
    });
    const admin = mockSb(
      {
        vendors: { data: [{ id: "v1", launch_area_ok: true }, { id: "v2", launch_area_ok: false }] },
        threads: [
          { data: null }, // last queue rank
          { data: null }, // queue v1
          { data: null }, // lock v2
          { data: [{ id: "t2", status: "locked" }] }, // the locked thread
        ],
        project_needs: { data: need("photographer") },
        messages: { data: null },
      },
      { data: [{ vendor_id: "v1" }, { vendor_id: "v2" }] }
    );
    h.admin = admin.sb;

    const r = await postProject(sb, "u1");
    expect(r).toEqual({ ok: true, data: { firstPost: true, matched: { photographer: 1 } } });
    const [queued, locked] = admin.called("threads", "upsert").map((c) => c.args[0]) as {
      vendor_id: string;
      status: string;
      queue_rank: number | null;
    }[][];
    expect(queued.map((x) => [x.vendor_id, x.status])).toEqual([["v1", "queued"]]);
    expect(locked.map((x) => [x.vendor_id, x.status, x.queue_rank])).toEqual([["v2", "locked", null]]);
    const posts = admin.called("messages", "insert")[0].args[0] as { thread_id: string; payload: { type: string } }[];
    expect(posts).toEqual([expect.objectContaining({ thread_id: "t2", sender: "system", payload: expect.objectContaining({ type: "project_post" }) })]);
  });
});

describe("advanceWaves after a vendor is released from locked", () => {
  it("doesn't post the wedding twice", async () => {
    const admin = mockSb({
      couple_projects: { data: { ...project, posted_at: "x" } },
      project_needs: { data: [need("photographer", { estimate_cap: 1 })] },
      threads: [{ data: [thread("t1", "queued", 1)] }, { data: [{ id: "t1" }] }, { data: [thread("t1", "open", 1)] }],
      messages: { data: [{ id: "m-post" }] }, // the post from when it was locked
    });
    h.admin = admin.sb;
    expect(await advanceWaves("p1")).toEqual({ asked: 1 });
    expect(admin.called("messages", "insert")).toHaveLength(0);
  });
});

describe("setRequestCap", () => {
  it("sets the cap and refuses going below what's in use", async () => {
    const { setRequestCap } = await import("./posting");
    const a = mockSb({ couple_projects: { data: { id: "p1" } }, project_needs: { data: { estimate_cap: 5 } } }, { data: 3 });
    const r = await setRequestCap(a.sb, "u", { category: "photographer", cap: 8 });
    expect(r.ok).toBe(true);
    expect(a.called("project_needs", "update")[0].args[0]).toEqual({ estimate_cap: 8 });
    const b = mockSb({ couple_projects: { data: { id: "p1" } }, project_needs: { data: { estimate_cap: 5 } } }, { data: 3 });
    const low = await setRequestCap(b.sb, "u", { category: "photographer", cap: 2 });
    expect(low.ok === false && low.error).toMatch(/already have 3/);
  });
});
