import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  auth: { getUser: vi.fn(), signInWithIdToken: vi.fn() },
  finish: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => ({ auth: h.auth }) }));
vi.mock("@/lib/google-finish", () => ({ finishGoogleSession: h.finish }));
import { POST } from "./route";

const guest = "11111111-1111-4111-8111-111111111111";
const base = { credential: "header.payload.signature-xxxxxxxx", nonce: "n".repeat(64) };
const post = (body: unknown) => POST(new Request("http://x/api/auth/google/token", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  process.env.GOOGLE_SIGNIN_ENABLED = "true";
  process.env.OAUTH_STATE_SECRET = "s".repeat(40);
  process.env.PUBLIC_RELEASE = "true";
  h.auth.getUser.mockResolvedValue({ data: { user: { id: guest, is_anonymous: true } } });
  h.auth.signInWithIdToken.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
  h.finish.mockResolvedValue("/vendor/business");
});

describe("POST /api/auth/google/token", () => {
  it("is off until switched on", async () => {
    delete process.env.GOOGLE_SIGNIN_ENABLED;
    expect((await post({ ...base, intent: "signin" })).status).toBe(503);
  });

  it("needs a token, a nonce, and a role + terms to sign up", async () => {
    expect((await post({ intent: "signin" })).status).toBe(400);
    expect((await post({ ...base, intent: "signup", acceptedTerms: true })).status).toBe(400);
    expect((await post({ ...base, intent: "signup", role: "vendor" })).status).toBe(400);
    expect(h.auth.signInWithIdToken).not.toHaveBeenCalled();
  });

  it("keeps couples out in Phase 1", async () => {
    process.env.PUBLIC_RELEASE = "false";
    delete process.env.PUBLIC_RELEASE_BETA_EMAILS;
    expect((await post({ ...base, intent: "signup", role: "couple", acceptedTerms: true })).status).toBe(403);
  });

  it("refuses a token Supabase rejects", async () => {
    h.auth.signInWithIdToken.mockResolvedValue({ data: { user: null }, error: { message: "bad nonce" } });
    expect((await post({ ...base, intent: "signin" })).status).toBe(401);
    expect(h.finish).not.toHaveBeenCalled();
  });

  it("signs in with the raw nonce and finishes with the choices and the guest session", async () => {
    const res = await post({ ...base, intent: "signup", role: "vendor", acceptedTerms: true, next: "https://evil.example" });
    expect(await res.json()).toEqual({ ok: true, redirectTo: "/vendor/business" });
    expect(h.auth.signInWithIdToken).toHaveBeenCalledWith({ provider: "google", token: base.credential, nonce: base.nonce });
    expect(h.finish.mock.calls[0][2]).toMatchObject({ intent: "signup", role: "vendor", next: null, guestId: guest });
    expect(h.finish.mock.calls[0][2].terms).toBeTruthy();
  });

  it("signs in without terms and no guest when not anonymous", async () => {
    h.auth.getUser.mockResolvedValue({ data: { user: null } });
    await post({ ...base, intent: "signin" });
    expect(h.finish.mock.calls[0][2]).toMatchObject({ intent: "signin", role: null, terms: null, guestId: null });
  });
});
