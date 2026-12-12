import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => {
  const chain: Record<string, unknown> = {};
  Object.assign(chain, {
    update: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    is: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    select: vi.fn(async () => ({ data: [{ id: "r2" }], error: null })),
  });
  return {
    rpc: vi.fn(async (_name: string) => ({ data: ["r1"] as unknown, error: null as { message: string } | null })),
    from: vi.fn(() => chain),
    chain,
    notify: vi.fn(async () => {}),
  };
});
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: { rpc: h.rpc, from: h.from } }));
vi.mock("@/lib/direct-request-notify", () => ({ notifyRequest: h.notify }));
import { GET } from "./route";

const call = (auth?: string) => GET(new Request("http://x/api/cron/direct-requests", { headers: auth ? { authorization: auth } : {} }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  h.rpc.mockClear();
  h.notify.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("GET /api/cron/direct-requests", () => {
  it("expires requests, tells couples, and reminds vendors once", async () => {
    const res = await call("Bearer s3cret");
    expect(await res.json()).toEqual({ expired: 1, reminded: 1 });
    expect(h.rpc).toHaveBeenCalledWith("expire_direct_requests");
    expect(h.notify).toHaveBeenCalledWith("r1", "expired");
    expect(h.notify).toHaveBeenCalledWith("r2", "reminder");
    expect(h.chain.is).toHaveBeenCalledWith("reminded_at", null);
  });

  it("refuses a wrong or missing secret", async () => {
    expect((await call("Bearer nope")).status).toBe(401);
    expect((await call()).status).toBe(401);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("reports a database error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    expect((await call("Bearer s3cret")).status).toBe(500);
  });
});
