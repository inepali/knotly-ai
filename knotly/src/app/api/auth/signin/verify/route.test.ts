import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  auth: { getUser: vi.fn(), verifyOtp: vi.fn() },
  complete: vi.fn<(guest: string | null, user: string) => Promise<{ role: string; conflicts: unknown[] }>>(async () => ({
    role: "vendor",
    conflicts: [],
  })),
  claim: vi.fn<(userId: string) => Promise<number>>(async () => 0),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => ({ auth: h.auth }) }));
vi.mock("@/lib/auth-session", () => ({ completeSignIn: h.complete }));
vi.mock("@/lib/public-chat-session", () => ({ claimChatsFromCookies: h.claim }));
import { POST } from "./route";

const post = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/auth/signin/verify", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.getUser.mockResolvedValue({ data: { user: null } });
  h.auth.verifyOtp.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
});

describe("AU-1.2 POST /api/auth/signin/verify", () => {
  it("refuses a wrong code and signs nobody in", async () => {
    h.auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: { message: "bad" } });
    const res = await post({ method: "email", identifier: "a@b.com", code: "123456" });
    expect(res.status).toBe(400);
    expect(h.complete).not.toHaveBeenCalled();
  });

  it("checks an email code and returns the role", async () => {
    const res = await post({ method: "email", identifier: "Shop@B.com", code: "123456" });
    expect(await res.json()).toEqual({ ok: true, role: "vendor", conflicts: [] });
    expect(h.auth.verifyOtp).toHaveBeenCalledWith({ email: "shop@b.com", token: "123456", type: "email" });
    expect(h.complete).toHaveBeenCalledWith(null, "u1");
    expect(h.claim).toHaveBeenCalledWith("u1");
  });

  it("merges this visit's guest wedding", async () => {
    h.auth.getUser.mockResolvedValue({ data: { user: { id: "g1", is_anonymous: true } } });
    await post({ method: "email", identifier: "a@b.com", code: "123456" });
    expect(h.complete).toHaveBeenCalledWith("g1", "u1");
  });

  it("checks a text code as sms", async () => {
    await post({ method: "phone", identifier: "+17045551234", code: "123456" });
    expect(h.auth.verifyOtp).toHaveBeenCalledWith({ phone: "+17045551234", token: "123456", type: "sms" });
  });

  it("refuses a code that isn't digits", async () => {
    const res = await post({ method: "email", identifier: "a@b.com", code: "abc" });
    expect(res.status).toBe(400);
    expect(h.auth.verifyOtp).not.toHaveBeenCalled();
  });
});
