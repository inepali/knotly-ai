import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({ auth: { signInWithOtp: vi.fn() } }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => ({ auth: h.auth }) }));
import { POST } from "./route";

const post = (body: Record<string, unknown>) =>
  POST(new Request("http://x/api/auth/signin/code", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  h.auth.signInWithOtp.mockResolvedValue({ error: null });
});

describe("AU-1.2 POST /api/auth/signin/code", () => {
  it("never creates an account and lowercases the email", async () => {
    const res = await post({ method: "email", identifier: "Shop@B.com" });
    expect(await res.json()).toEqual({ ok: true });
    expect(h.auth.signInWithOtp).toHaveBeenCalledWith({
      email: "shop@b.com",
      options: { shouldCreateUser: false },
    });
  });

  it("answers the same for an unknown account", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.auth.signInWithOtp.mockResolvedValue({ error: { code: "otp_disabled", status: 422, message: "Signups not allowed" } });
    const res = await post({ method: "email", identifier: "nobody@b.com" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("says so when too many codes were sent", async () => {
    h.auth.signInWithOtp.mockResolvedValue({ error: { code: "over_email_send_rate_limit", status: 429, message: "x" } });
    const res = await post({ method: "email", identifier: "a@b.com" });
    expect(res.status).toBe(429);
  });

  it("sends a text for a phone number", async () => {
    await post({ method: "phone", identifier: "+17045551234" });
    expect(h.auth.signInWithOtp).toHaveBeenCalledWith({ phone: "+17045551234", options: { shouldCreateUser: false } });
  });

  it("refuses a malformed email", async () => {
    const res = await post({ method: "email", identifier: "nope" });
    expect(res.status).toBe(400);
    expect(h.auth.signInWithOtp).not.toHaveBeenCalled();
  });
});
