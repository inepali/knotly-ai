import { describe, it, expect } from "vitest";
import { googleSignInEnabled, readState, signState } from "./oauth-state";

const secret = "x".repeat(40);
const base = { intent: "signup" as const, role: "vendor" as const, terms: "2026-09", next: null, guestId: null };

describe("oauth state cookie", () => {
  it("round-trips", () => {
    expect(readState(signState(base, secret), secret)).toMatchObject(base);
  });
  it("ignores an edited cookie", () => {
    const [p, s] = signState(base, secret).split(".");
    const edited = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, "base64url").toString()), role: "couple" })).toString("base64url");
    expect(readState(`${edited}.${s}`, secret)).toBeNull();
  });
  it("ignores another secret, junk and an expired cookie", () => {
    expect(readState(signState(base, secret), "y".repeat(40))).toBeNull();
    expect(readState("nope", secret)).toBeNull();
    expect(readState(signState(base, secret, 0), secret, 11 * 60 * 1000)).toBeNull();
  });
});

describe("googleSignInEnabled", () => {
  it("needs the switch and a long enough secret", () => {
    expect(googleSignInEnabled({ GOOGLE_SIGNIN_ENABLED: "true", OAUTH_STATE_SECRET: secret })).toBe(true);
    expect(googleSignInEnabled({ GOOGLE_SIGNIN_ENABLED: "true", OAUTH_STATE_SECRET: "short" })).toBe(false);
    expect(googleSignInEnabled({ OAUTH_STATE_SECRET: secret })).toBe(false);
  });
});
