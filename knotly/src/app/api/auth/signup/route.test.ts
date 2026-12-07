import { describe, it, expect, vi, beforeEach } from "vitest";

const auth = {
  getUser: vi.fn(),
  signInAnonymously: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
};
const { deleteUser } = vi.hoisted(() => ({ deleteUser: vi.fn(async (_id: string) => ({ error: null })) }));
vi.mock("@/lib/supabase/server", () => ({ supabaseServer: async () => ({ auth }) }));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: { auth: { admin: { deleteUser } } } }));
import { POST } from "./route";

const post = (body: unknown) =>
  POST(new Request("http://x/api/auth/signup", { method: "POST", body: JSON.stringify(body) }));
const email = { method: "email", identifier: "a@b.com" };

beforeEach(() => {
  vi.clearAllMocks();
  auth.updateUser.mockResolvedValue({ error: null });
  process.env.PUBLIC_RELEASE = "true";
  delete process.env.PUBLIC_RELEASE_BETA_EMAILS;
  delete process.env.SMS_CODES_ENABLED;
});

describe("POST /api/auth/signup", () => {
  it("rejects a bad identifier", async () => {
    const res = await post({ method: "email", identifier: "nope" });
    expect(res.status).toBe(400);
    expect(auth.getUser).not.toHaveBeenCalled();
  });

  it("refuses someone who is already signed in", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "u1", is_anonymous: false } } });
    const res = await post(email);
    expect(res.status).toBe(400);
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("starts an anonymous session when there is none, then sends the code", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null } });
    auth.signInAnonymously.mockResolvedValue({ data: { user: { id: "g1", is_anonymous: true } }, error: null });
    const res = await post(email);
    expect(await res.json()).toEqual({ ok: true });
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();
    expect(auth.updateUser).toHaveBeenCalledWith({ email: "a@b.com" });
  });

  it("reuses an existing guest session", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "g1", is_anonymous: true } } });
    await post(email);
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("fails cleanly when the anonymous session can't start", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null } });
    auth.signInAnonymously.mockResolvedValue({ data: { user: null }, error: { code: "x", message: "off" } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post(email);
    expect(res.status).toBe(400);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("tells an existing account to sign in", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "g1", is_anonymous: true } } });
    auth.updateUser.mockResolvedValue({ error: { code: "email_exists", message: "dup" } });
    const res = await post(email);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ ok: false, exists: true });
  });
});

describe("POST /api/auth/signup before the public release (Phase 1)", () => {
  beforeEach(() => {
    process.env.PUBLIC_RELEASE = "false";
    auth.getUser.mockResolvedValue({ data: { user: { id: "g1", is_anonymous: true } } });
  });

  it("sends no code for a new couple", async () => {
    const res = await post({ ...email, role: "couple" });
    expect(res.status).toBe(403);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("sends the code for a vendor, or when no role is given", async () => {
    expect((await post({ ...email, role: "vendor" })).status).toBe(200);
    expect((await post(email)).status).toBe(200);
  });
});

describe("POST /api/auth/signup when no code goes out", () => {
  beforeEach(() => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "g1", is_anonymous: true } } });
  });

  it("undoes the account when Supabase attaches the email without a code (Confirm email off)", async () => {
    auth.updateUser.mockResolvedValue({ data: { user: { id: "g1", email: "a@b.com" } }, error: null });
    const res = await post(email);
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/couldn't send your code/);
    expect(auth.signOut).toHaveBeenCalled();
    expect(deleteUser).toHaveBeenCalledWith("g1");
  });

  it("is fine when the email is waiting for its code", async () => {
    auth.updateUser.mockResolvedValue({ data: { user: { id: "g1", email: "", new_email: "a@b.com" } }, error: null });
    expect(await (await post(email)).json()).toEqual({ ok: true });
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it("refuses phone sign-up until text codes are set up", async () => {
    const res = await post({ method: "phone", identifier: "+17045551234" });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/use your email|sign up with your email/i);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("explains a missing SMS provider instead of showing the raw error", async () => {
    process.env.SMS_CODES_ENABLED = "true";
    auth.updateUser.mockResolvedValue({ data: {}, error: { code: "unexpected_failure", message: "missing Twilio account SID" } });
    const res = await post({ method: "phone", identifier: "+17045551234" });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/couldn't send your code/);
  });
});
