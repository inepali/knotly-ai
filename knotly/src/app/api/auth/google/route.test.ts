import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  auth: { getUser: vi.fn(), signInWithOAuth: vi.fn() },
  set: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => ({ auth: h.auth }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: h.set }) }));
vi.mock("@/lib/site", () => ({ requestSiteUrl: async () => "https://knotly.net" }));
import { POST } from "./route";
import { readState } from "@/lib/oauth-state";

const secret = "s".repeat(40);
const post = (body: unknown) => POST(new Request("http://x/api/auth/google", { method: "POST", body: JSON.stringify(body) }));

beforeEach(() => {
  vi.clearAllMocks();
  process.env.GOOGLE_SIGNIN_ENABLED = "true";
  process.env.OAUTH_STATE_SECRET = secret;
  process.env.PUBLIC_RELEASE = "true";
  h.auth.getUser.mockResolvedValue({ data: { user: { id: "11111111-1111-4111-8111-111111111111", is_anonymous: true } } });
  h.auth.signInWithOAuth.mockResolvedValue({ data: { url: "https://accounts.google.com/x" }, error: null });
});

describe("POST /api/auth/google", () => {
  it("is off until switched on", async () => {
    delete process.env.GOOGLE_SIGNIN_ENABLED;
    expect((await post({ intent: "signin" })).status).toBe(503);
  });

  it("needs a role and terms to sign up", async () => {
    expect((await post({ intent: "signup", acceptedTerms: true })).status).toBe(400);
    expect((await post({ intent: "signup", role: "vendor" })).status).toBe(400);
    expect(h.auth.signInWithOAuth).not.toHaveBeenCalled();
  });

  it("keeps couples out in Phase 1", async () => {
    process.env.PUBLIC_RELEASE = "false";
    delete process.env.PUBLIC_RELEASE_BETA_EMAILS;
    expect((await post({ intent: "signup", role: "couple", acceptedTerms: true })).status).toBe(403);
  });

  it("remembers the choices in a signed cookie and returns Google's address", async () => {
    const res = await post({ intent: "signup", role: "vendor", acceptedTerms: true, next: "https://evil.example" });
    expect(await res.json()).toEqual({ ok: true, url: "https://accounts.google.com/x" });
    const state = readState(h.set.mock.calls[0][1], secret);
    expect(state).toMatchObject({ intent: "signup", role: "vendor", next: null, guestId: "11111111-1111-4111-8111-111111111111" });
    expect(h.auth.signInWithOAuth.mock.calls[0][0].options.redirectTo).toBe("https://knotly.net/auth/callback");
  });
});
